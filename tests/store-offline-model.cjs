// A loopback Responses provider for the native desktop release test.
const http = require('node:http');
const {randomUUID} = require('node:crypto');

async function startModel() {
  let asked = false;
  let declarations = [];
  const server = http.createServer(async (request, reply) => {
    if (request.method !== 'POST' || !request.url.endsWith('/responses')) {
      reply.writeHead(200, {'Content-Type': 'application/json'}).end('{"data":[]}');
      return;
    }
    try {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (input.tools?.length) declarations = input.tools;
      const lastUser = (input.input || []).filter(item => item.role === 'user').at(-1);
      const question = JSON.stringify(lastUser || {}).includes('Ask the store fixture question');
      let item;
      if (question && !asked) {
        const tools = declarations.flatMap(t => t.tools ? t.tools.map(inner => ({name: inner.name, namespace:t.name})) : [{name:t.name}]);
        const choices = ['request_user_input_async', 'request_user_input'];
        // Some Store builds defer tool discovery, with the app server still
        // resolving native input through the functions namespace.
        const tool = choices.map(n => tools.find(t => t.name===n || t.name==='functions_'+n)).find(Boolean) ||
          {name:'request_user_input',namespace:'functions'};
        const title = 'Which fruit should the release test use?';
        const options = ['Cedar apple','Pear'];
        const args = tool.name.endsWith('_async') ? {questions:[{title,options}]} : {questions:[
          {header:'Fruit',id:'release_fruit',question:title,options:options.map(label=>({label,description:'Choose '+label+'.'}))}
        ]};
        asked = true;
        item = {type:'function_call',id:'fc_'+randomUUID(),call_id:'call_'+randomUUID(),
          name:tool.name,namespace:tool.namespace || 'functions',arguments:JSON.stringify(args),status:'completed'};
      } else {
        // Title-generation requests may also hit this fixture. Only submitted
        // chat turns are used by the test to identify the active chat and turn.
        const text = question ? 'Release test answer received.' : 'Project release report completed.';
        item = {type:'message',id:'msg_'+randomUUID(),role:'assistant',phase:'final_answer',status:'completed',
          content:[{type:'output_text',text,annotations:[]}]};
      }
      const response = {id:'resp_'+randomUUID(),object:'response',model:'offline-test',created_at:Math.floor(Date.now()/1000),
        status:'completed',output:[item],usage:{input_tokens:35,output_tokens:15,total_tokens:50}};
      let sequence=0;
      reply.writeHead(200, {'Content-Type':'text/event-stream','Cache-Control':'no-cache'});
      function emit(type, data) {
        reply.write('event: '+type+'\ndata: '+JSON.stringify({type,sequence_number:sequence++,...data})+'\n\n');
      }
      emit('response.created',{response:{...response,status:'in_progress',output:[],usage:null}});
      emit('response.output_item.added',{output_index:0,item:{...item,status:'in_progress',
        ...(item.type==='function_call'?{arguments:''}:{content:[]})}});
      if (item.type==='function_call')
        emit('response.function_call_arguments.delta',{output_index:0,item_id:item.id,delta:item.arguments});
      else
        emit('response.output_text.delta',{output_index:0,item_id:item.id,content_index:0,delta:item.content[0].text});
      emit('response.output_item.done',{output_index:0,item});
      emit('response.completed',{response});
      reply.end();
    } catch (error) {
      console.error('Store test model:',error.message);
      if (!reply.headersSent) reply.writeHead(500);
      reply.end();
    }
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  return server;
}

module.exports = {startModel};
if (require.main === module) startModel().then(server => console.log(server.address().port)).catch(e=>{console.error(e);process.exitCode=1;});
