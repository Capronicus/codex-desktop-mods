"""Convert local sidebar groups using Codex metadata and the desktop's saved layout."""
from collections import Counter
from contextlib import closing
from pathlib import Path
import os
import sqlite3
import subprocess
import sys
import time
import uuid

import desktop_layout as desktop
from native_names import native_api
import projects
import sync

QUEUE = "sidebar-group-change.json"
STORE = "codex-mods-sidebar-groups-v1"
ITEM = desktop.ITEM


def group_state(layout):
    return layout.data.get(STORE, {}).get(layout.account, {})


SECTION = "custom:"
MAX_LEVELS = 3


def placement(layout, action, source, parent):
    """Return the owning project and descendant sections. Legacy project parents are bare IDs."""
    sections = {SECTION + row["id"]: row for row in layout.sections if row["id"] != desktop.PINNED}
    available = layout.subsection_projects()
    parents = {SECTION + key: value for key, value in group_state(layout).get("parents", {}).items()
               if SECTION + key in sections}
    root = source if action == "demote" else SECTION + source
    children = {}
    for node, owner in parents.items():
        children.setdefault(owner, []).append(node)
    descendants = {}
    pending = [(root, 1)]
    while pending:
        node, height = pending.pop()
        if node in descendants:
            raise ValueError("A group cannot be placed inside itself or one of its subsections.")
        descendants[node] = height
        pending.extend((child, height + 1) for child in children.get(node, []))
    owner = parent
    ancestors = set()
    while owner:
        if owner in descendants or owner in ancestors:
            raise ValueError("A group cannot be placed inside itself or one of its subsections.")
        ancestors.add(owner)
        if owner in available:
            break
        if owner not in sections:
            raise ValueError("Choose an existing local project or custom section.")
        owner = parents.get(owner, "")
    if len(ancestors) + max(descendants.values()) > MAX_LEVELS:
        raise ValueError("Groups can be three levels deep. Choose a higher parent or move a child first.")
    if owner:
        project_items = {"codex:project:" + owner, "codex:project:" + (layout.project_ids.get(owner) or owner)}
        backing = available[owner].get("chatGptBacking") or {}
        if backing.get("projectId"):
            project_items.add("chatgpt:project:" + backing["projectId"])
        if any(project_items.intersection(sections[node].get("itemKeys", [])) for node in descendants if node in sections):
            raise ValueError("Move the parent project out of this section first.")
    return owner, [node[len(SECTION):] for node in descendants if node != root]


def distinct_labels(parents, sections):
    """Keep stored names unchanged. Distinguish same-name move destinations."""
    counts = Counter(name.strip().casefold() for name in
                     [*(p["name"] for p in parents.values()), *sections.values()])
    labels = {}
    for key, project in parents.items():
        name = project["name"]
        if counts[name.strip().casefold()] < 2:
            continue
        folder = next((p for p in project.get("rootPaths") or [] if isinstance(p, str) and p), "")
        cloud = (project.get("chatGptBacking") or {}).get("projectId")
        kind = folder or ("Cloud " + cloud if cloud else "Local project")
        labels[key] = f"{name} · {kind} · {key[-6:]}"
    for key, name in sections.items():
        if counts[name.strip().casefold()] > 1:
            labels[SECTION + key] = f"{name} · Section · {key[-6:]}"
    return labels


def target_label(groups, key):
    parts, seen = [], set()
    while key and key not in seen:
        seen.add(key)
        section = key.startswith(SECTION)
        name = groups["sections"].get(key[7:]) if section else groups["projects"].get(key)
        if not name:
            break
        parts.append(groups["displayLabels"].get(key, name))
        key = groups["parents"].get(key[7:]) if section else None
    return " › ".join(reversed(parts))


def inventory(layout=None):
    layout = layout or desktop.Layout(sync.HOME)
    sections = {s["id"]: s["name"] for s in layout.sections if s["id"] != desktop.PINNED}
    parents = layout.subsection_projects()
    local = {key: project["name"] for key, project in parents.items()}
    job = sync.read_json(sync.STATE / QUEUE, {})
    return {"projects": local, "linkedProjects": [key for key,p in parents.items() if p.get("chatGptBacking")],
            "displayLabels": distinct_labels(parents, sections),
            "projectAliases": {native:key for key,native in layout.project_ids.items() if key in parents},
            "sections": sections, "parents": group_state(layout).get("parents", {}),
            "ready": bool(layout.enabled and layout.account), "pending": job.get("label", "") if job.get("account")==layout.account else "",
            "started": bool(job.get("started")), "error": job.get("error", "") if job.get("account")==layout.account else ""}


def group_chats():
    if not (sync.HOME / "state_5.sqlite").is_file():
        return {}
    return {tid: r.get("name") or r.get("title") or tid for tid, r in sync.catalog(include_titles=True).items()
            if not r["archived"] and "subagent" not in (r.get("source") or "")}


def group_batch(steps, commit=False, review=""):
    """Preview on a disposable layout in memory. Queue only the exact reviewed plan."""
    if not isinstance(steps, list) or len(steps) > 100:
        raise ValueError("A batch can contain up to 100 changes.")
    with sync.lock(sync.STATE / "sync.lock"):
        layout = desktop.Layout(sync.HOME)
        if not layout.account or not layout.enabled:
            raise ValueError("Sign in to organize this sidebar.")
        group_snapshot = inventory(layout)
        group_snapshot["parents"] = dict(group_snapshot["parents"])
        parents = layout.data.setdefault(STORE, {}).setdefault(layout.account, {}).setdefault("parents", {})
        titles = group_chats()
        jobs, lines = [], []
        for step in steps:
            if not isinstance(step, dict) or set(step) - {"action","source","parent","name","chats"}:
                raise ValueError("Invalid sidebar change.")
            action, source, parent, name = (step.get(k, "") for k in ("action","source","parent","name"))
            if not all(isinstance(v,str) for v in (action, source, parent, name)):
                raise ValueError("Invalid sidebar group.")
            groups = inventory(layout)
            jid = str(uuid.uuid4())
            ids = step.get("chats", [])
            if action == "create":
                if (not projects.valid_id(source) or source in groups["sections"] or source in groups["projects"]
                        or not parent or not name.strip() or len(name.strip()) > 150):
                    raise ValueError("Choose a parent and a new subsection name.")
                placement(layout, action, "", parent)
                layout.sections.append({"id":source,"name":name.strip(),"itemKeys":[]})
                label = name.strip()
            elif action == "move" and source in groups["sections"]:
                placement(layout, action, source, parent)
                label = groups["sections"][source]
            elif action == "assign" and parent:
                if (not isinstance(ids,list) or not 1 <= len(ids) <= 500 or
                        any(not isinstance(t,str) or t not in titles for t in ids)):
                    raise ValueError("Choose existing local chats.")
                # Chats can live at any level, including the deepest subsection.
                if parent.startswith(SECTION):
                    if parent[7:] not in groups["sections"]: raise ValueError("Unknown section.")
                elif parent not in groups["projects"]: raise ValueError("Unknown project.")
                label = ", ".join(titles[t] for t in ids)
            else:
                raise ValueError("Choose an existing section or project.")
            location = target_label(groups, parent)
            if action != "assign":
                if parent: parents[source] = parent
                else: parents.pop(source,None)
            lines.append(("Create " if action=="create" else "Move ") + label + " → " + (location or "Top-level sections"))
            jobs.append({"account":layout.account,"action":action,"source":source if action=="move" else "",
                         "parent":parent,"name":label,"label":label,"folder":"","id":jid,
                         "newId":source if action=="create" else "", "chats":list(dict.fromkeys(ids)) if action=="assign" else []})
        digest = sync.digest(sync.encode([layout.account, steps, lines, group_snapshot]))
        result = {"groups":inventory(layout),"preview":lines,"review":digest}
        if not commit: return result
        if review != digest: raise ValueError("The sidebar changed. Refresh the batch preview before applying.")
        if not jobs or (sync.STATE / QUEUE).exists(): raise ValueError("Finish the pending batch before applying another.")
        sync.atomic(sync.STATE / QUEUE, sync.encode({**jobs[0], "remaining":jobs[1:]}))
        start_worker(sync.HOME)
        return {"queued":len(jobs)}


def change(action, source="", parent="", name="", folder=""):
    home, directory = sync.HOME, sync.STATE
    with sync.lock(directory / "sync.lock"):
        path = directory / QUEUE
        job = sync.read_json(path, {})
        layout = desktop.Layout(home)
        if not layout.account or not layout.enabled:
            raise ValueError("Sign in to the desktop to organize local projects and sections.")
        if job:
            if job["account"] != layout.account:
                raise ValueError("A group change is pending for another signed-in account.")
            if action == "cancel" and not job.get("started"):
                path.unlink()
                return {"cancelled": True}
            if action != "retry":
                raise ValueError("Finish the pending sidebar change first.")
        else:
            groups = inventory()
            if action == "promote" and parent:
                raise ValueError("A local project must be at the top level.")
            placement(layout, action, source, parent)
            if action == "create":
                if not parent or not name.strip() or len(name.strip()) > 150:
                    raise ValueError("Choose a parent and enter a subsection name (up to 150 characters).")
                label = name.strip()
            elif action in ("promote", "move") and source in groups["sections"]:
                label = groups["sections"][source]
            elif action == "demote" and source in groups["projects"] and source not in groups["linkedProjects"] and source != parent:
                label = groups["projects"][source]
            else:
                raise ValueError("Choose an existing local sidebar group.")
            if folder and (action != "promote" or not Path(folder).is_absolute() or not Path(folder).is_dir()):
                raise ValueError("Choose an existing absolute folder for the new project.")
            job = {"id": str(uuid.uuid4()), "action": action, "source": source, "parent": parent,
                   "name": label, "label": label, "folder": folder, "account": layout.account}
            sync.atomic(path, sync.encode(job))
        start_worker(home)
        return {"queued": True}


def start_worker(home):
    options = {"creationflags": subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP} if os.name == "nt" else {"start_new_session": True}
    subprocess.Popen([sys.executable, str(Path(__file__).resolve()), str(home)], stdin=subprocess.DEVNULL,
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, **options)


def thread_members(home, column, native):
    if not native:
        return set()
    with closing(sqlite3.connect((home / "state_5.sqlite").as_uri() + "?mode=ro", uri=True)) as db:
        return {r[0] for r in db.execute("SELECT id FROM threads WHERE " + column + "=?", (native,))}


def native_rows(call, method):
    rows, cursor = {}, None
    while True:
        result = call(method, {"cursor": cursor} if cursor else {})
        rows.update((r["id"], r) for r in result["data"])
        cursor = result.get("nextCursor")
        if not cursor:
            return rows


def preserve_exclusions(home, members, source_project):
    directory = home / "chat-sync"
    config_path = directory / "config.json"
    cfg = sync.read_json(config_path, {})
    if cfg:
        vault = Path(cfg["folder"]) / "codex-chat-sync-v1"
        sharing = projects.Sharing(cfg, vault, sync.catalog(), home)
        protected = set(members) & sharing.private_chats
        if source_project in sharing.private_projects:
            protected.update(members)
        if protected.difference(cfg.get("private_chats", [])):
            cfg["private_chats"] = sorted(protected.union(cfg.get("private_chats", [])))
            sync.atomic(config_path, sync.encode(cfg))
    else:
        path = directory / "disconnected.json"
        saved = sync.read_json(path, {})
        exclusions = saved.get("exclusions", {})
        if source_project in exclusions.get("private_projects", []):
            exclusions["private_chats"] = sorted(set(members).union(exclusions.get("private_chats", [])))
            sync.atomic(path, sync.encode(saved))


def run_change(home, call):
    directory = home / "chat-sync"
    path = directory / QUEUE
    job = sync.read_json(path)
    if not job or desktop.desktop_running():
        return False
    layout = desktop.Layout(home)
    if layout.account != job["account"]:
        raise ValueError("Sign back in to the account that requested this change.")
    def save(**changes):
        job.update(changes)
        sync.atomic(path, sync.encode(job))

    local = layout.data.setdefault("local-projects", {})
    maps = layout.data.setdefault("app-server-project-id-by-legacy-project-id-by-host", {}).setdefault(layout.host, {})
    atoms = layout.data.setdefault("electron-persisted-atom-state", {})
    bucket = atoms.setdefault(desktop.SECTIONS, {}).setdefault(layout.account, {})
    bucket.setdefault("collapsedSectionIds", [])
    bucket.setdefault("sectionOrder", [])
    sections = bucket.setdefault("sections", [])
    state = layout.data.setdefault(STORE, {}).setdefault(layout.account, {})
    parents = state.setdefault("parents", {})
    retained = state.setdefault("retainedProjects", {})
    action, source, parent = (job[k] for k in ("action","source","parent"))
    native_projects = native_rows(call, "project/list")
    native_sections = native_rows(call, "threadSection/list")
    def project_id(key):
        mapped = maps.get(key, key)
        if mapped in native_projects:
            return mapped
        return next((i for i,p in native_projects.items() if p["metadata"].get("codex.localProjectId") == key), None)

    # Freeze membership before any RPC. A retry can finish after a partial move.
    if not job.get("started"):
        section = next((s for s in sections if s["id"] == source), {})
        project = local.get(source, {})
        if action == "assign":
            leaf = next((s for s in sections if SECTION+s["id"] == parent), None)
            if parent.startswith(SECTION) and not leaf or not parent.startswith(SECTION) and parent not in layout.subsection_projects():
                raise ValueError("The destination group changed. Check the pending batch.")
            owner = parent
            seen = set()
            while owner.startswith(SECTION):
                if owner in seen: raise ValueError("The destination has a cycle.")
                seen.add(owner)
                owner = parents.get(owner[7:], "")
            nested = []
        else:
            owner, nested = placement(layout, action, source, parent)
        if action == "demote" and (not project or project.get("chatGptBacking")) or action in ("move","promote") and not section:
            raise ValueError("This group changed. Cancel and select its current sidebar entry.")
        pid = project_id(source) if action == "demote" else None
        sid = section.get("hostSectionIds", {}).get("local")
        if not sid and source in native_sections:
            sid = source
        if action == "demote":
            members = thread_members(home, "project_id", pid)
            members.update(t for t, row in layout.data.get("thread-project-assignments", {}).items()
                           if row.get("projectKind") == "local" and row.get("projectId") == source)
        else:
            members = thread_members(home, "thread_section_id", sid)
            members.update(k[len(ITEM):] for k in section.get("itemKeys", []) if k.startswith(ITEM))
        if action == "assign":
            members = set(job["chats"])
            sid = leaf.get("hostSectionIds", {}).get("local") or (leaf["id"] if leaf["id"] in native_sections else None) if leaf else None
        # A descendant keeps its own native section when the enclosing project changes.
        nested_members = set()
        for row in sections:
            if row["id"] in nested:
                native = row.get("hostSectionIds", {}).get("local") or (row["id"] if row["id"] in native_sections else None)
                nested_members.update(thread_members(home, "thread_section_id", native))
                nested_members.update(k[len(ITEM):] for k in row.get("itemKeys", []) if k.startswith(ITEM))
        members.difference_update(nested_members)
        # Mixed sections keep their nonlocal members in a subsection of the new project.
        mixed = any(not k.startswith(ITEM) for k in section.get("itemKeys", [])) or any(k != "local" for k in section.get("hostSectionIds", {}))
        previous = retained.get(source, {}) if action == "promote" else {}
        preserve_exclusions(home, members | nested_members, source if action=="demote" else None)
        target = job.get("newId") or previous.get("stable") or source or str(uuid.uuid4())
        if ((action == "promote" and (target in local or mixed and target == source))
                or (action in ("create", "demote") and any(s["id"] == target for s in sections))):
            target = str(uuid.uuid4())
        old_sections = {k[len(ITEM):]: s["id"] for s in sections for k in s.get("itemKeys", [])
                        if k.startswith(ITEM) and k[len(ITEM):] in members}
        save(started=True, owner=owner, nestedMembers=sorted(nested_members), members=sorted(members), oldProject=pid, oldSection=sid, target=target, mixed=mixed,
             priorSections=old_sections if action == "demote" else previous.get("sections", {}),
             children=[s for s,p in parents.items() if p == (source if action == "demote" else SECTION + source)],
             legacyChildren=previous.get("children", []) if action == "promote" else [],
             original=project if action == "demote" else previous.get("record", {}),
             nativeRecord=native_projects.get(pid, {}) if action == "demote" else previous.get("native", {}))

    target, members = job["target"], job["members"]
    # The atomic desktop layout commit precedes retiring the empty native group.
    if state.get("applied") != job["id"]:
        owner = job.get("owner", parent)
        if ((owner and owner not in layout.subsection_projects()) or
                (parent.startswith(SECTION) and parent[len(SECTION):] not in {s["id"] for s in sections})):
            raise ValueError("The parent project is no longer available.")
        dest_project = project_id(owner) if owner else None
        if owner and not dest_project and local[owner].get("chatGptBacking") and (members or job.get("nestedMembers")):
            raise ValueError("The linked project is not available in the local Codex catalogue.")
        if owner and not dest_project and not local[owner].get("chatGptBacking"):
            record = local[owner]
            p = call("project/create", {"name":record["name"], "roots":[{"path":r} for r in record.get("rootPaths", [])],
                     "metadata":{"codex.localProjectId":owner}, "idempotencyKey":"chat-sync:"+owner})["project"]
            maps[owner] = dest_project = p["id"]
        dest_section = job["oldSection"] if action in ("move","assign") or action == "promote" and job["mixed"] else None
        if action in ("create", "demote") or (action == "assign" and parent.startswith(SECTION) and not dest_section):
            leaf = next((s for s in sections if SECTION + s["id"] == parent), None)
            section_name = leaf["name"] if action == "assign" else job["name"]
            # section/create has no idempotency key. Recover an interrupted create by its unique temporary name.
            temporary = "Sidebar change " + job["id"]
            dest_section = job.get("newSection") or next((i for i,s in native_sections.items() if s["name"] == temporary), None)
            if not dest_section:
                dest_section = call("threadSection/create", {"name":temporary})["section"]["id"]
            save(newSection=dest_section)
            call("threadSection/update", {"sectionId":dest_section,"name":section_name})
            if action == "assign":
                leaf.setdefault("hostSectionIds", {})["local"] = dest_section
        now = int(time.time() * 1000)
        if action == "promote":
            record = dict(job["original"])
            roots = record.get("rootPaths", []) or [r["path"] for r in job["nativeRecord"].get("roots", [])]
            if job["folder"]:
                roots = list(dict.fromkeys([job["folder"], *roots]))
            metadata = {**job["nativeRecord"].get("metadata", {}), "codex.localProjectId":target}
            p = call("project/create", {"name":job["name"], "roots":[{"path":r} for r in roots],
                     "metadata":metadata, "idempotencyKey":"group-change:"+job["id"]})["project"]
            dest_project = maps[target] = p["id"]
            local[target] = {**record, "id":target, "name":job["name"], "rootPaths":roots,
                             "createdAt":record.get("createdAt",now), "updatedAt":now}
            order = layout.data.setdefault("project-order", [])
            if target not in order: order.append(target)
            if job["mixed"]: parents[source] = target
            else:
                sections[:] = [s for s in sections if s["id"] != source]
                parents.pop(source, None)
                bucket["sectionOrder"] = [k for k in bucket.get("sectionOrder", []) if k != "custom:"+source]
            retained.pop(source,None)
            for child in job.get("children", []) + job.get("legacyChildren", []):
                if any(s["id"] == child for s in sections): parents[child] = target
        elif action in ("create","demote"):
            sections.append({"id":target,"name":job["name"],"hostSectionIds":{"local":dest_section},"itemKeys":[]})
            order = bucket.setdefault("sectionOrder", [])
            if "custom:"+target not in order: order.append("custom:"+target)
            if action == "demote":
                retained[target] = {"stable":source,"record":job["original"],"native":job["nativeRecord"],
                                    "sections":job["priorSections"]}
                local.pop(source,None)
                maps.pop(source,None)
                layout.data["project-order"] = [k for k in layout.data.get("project-order", []) if k != source]
                for sid, previous in list(parents.items()):
                    if previous == source:
                        parents[sid] = SECTION + target
                for s in sections:
                    s["itemKeys"] = [k for k in s.get("itemKeys", []) if k != "codex:project:"+source]
        if action not in ("promote","assign"):
            if parent: parents[target] = parent
            else: parents.pop(target,None)
        assignments = layout.data.setdefault("thread-project-assignments", {})
        projectless = layout.data.setdefault("projectless-thread-ids", [])
        member_keys = {ITEM+t for t in members}
        if action != "move":
            for s in sections:
                s["itemKeys"] = [k for k in s.get("itemKeys", []) if k not in member_keys]
                if action == "assign" and SECTION + s["id"] == parent or s["id"] == target and action=="demote" or s["id"]==source and action=="promote" and job["mixed"]:
                    s["itemKeys"].extend(ITEM+t for t in members)
        for tid in members + job.get("nestedMembers", []):
            if action != "move" or owner:
                call("thread/metadata/update", {"threadId":tid, "projectId":dest_project or ""})
                if dest_project:
                    assignments[tid] = {"projectKind":"local","projectId":target if action=="promote" else owner}
                    layout.data.setdefault("thread-project-membership-host-ids", {})[tid] = "local"
                    if tid in projectless: projectless.remove(tid)
                else:
                    assignments.pop(tid,None)
                    if tid not in projectless: projectless.append(tid)
            if action != "move" and ITEM + tid in member_keys:
                sid = dest_section
                if action == "promote" and not job["mixed"]:
                    old = next((s for s in sections if s["id"] == job["priorSections"].get(tid)), None)
                    if old:
                        sid = old.get("hostSectionIds",{}).get("local")
                        if ITEM+tid not in old["itemKeys"]: old["itemKeys"].append(ITEM+tid)
                call("thread/section/move", {"threadId":tid, "sectionId":sid})
                if sid: bucket.setdefault("threadHostIds", {})[tid] = "local"
        state["applied"] = job["id"]
        if desktop.desktop_running() or layout.path.read_bytes() != layout.original:
            return False
        sync.atomic(layout.path, sync.encode(layout.data))
    for kind, ident, rows, column in [
        ("project", job["oldProject"] if action=="demote" else None, native_projects, "project_id"),
        ("threadSection", job["oldSection"] if action=="promote" and not job["mixed"] else None, native_sections, "thread_section_id")
    ]:
        if ident in rows and not thread_members(home, column, ident):
            call(kind+"/delete", {("projectId" if kind=="project" else "sectionId"):ident})
    remaining = job.get("remaining", [])
    if remaining:
        sync.atomic(path, sync.encode({**remaining[0],"remaining":remaining[1:]}))
        return False
    path.unlink()
    return True


def finish(home):
    directory = home / "chat-sync"
    try:
        with sync.lock(directory / "sidebar-group-worker.lock"):
            while (directory / QUEUE).is_file():
                pid = desktop.desktop_pid()
                if pid:
                    desktop.wait_for_exit(pid)
                    continue
                try:
                    with sync.lock(directory / "sync.lock"):
                        with native_api(home) as call:
                            if run_change(home, call): return
                except sync.Busy:
                    pass
                except (ValueError, KeyError, OSError, EOFError, sqlite3.Error) as error:
                    with sync.lock(directory / "sync.lock"):
                        job = sync.read_json(directory / QUEUE)
                        if job: sync.atomic(directory / QUEUE, sync.encode({**job,"error":str(error)}))
                    return
                time.sleep(.5)
    except sync.Busy:
        pass


if __name__ == "__main__":
    finish(Path(sys.argv[1]))
