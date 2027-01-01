"""Compose the same mod assets for each supported desktop packaging layout."""

BUNDLES = {
    'sidebar-colours.js': ('chat-history-search.js', 'chat-review-tools.js', 'group-chat-tools.js', 'project-insights.js', 'project-inbox.js', 'saved-work-sessions.js', 'sidebar-colours.js'),
    'chat-details-main.cjs': ('project-folders.cjs', 'chat-details-main.cjs', 'local-history-search.cjs', 'chat-review-tools.cjs', 'project-insights.cjs', 'saved-work-sessions.cjs'),
}


def asset_text(source, name):
    return '\n'.join((source / part).read_text(encoding='utf-8') for part in BUNDLES.get(name, (name,)))
