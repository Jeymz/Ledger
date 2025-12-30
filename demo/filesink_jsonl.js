const { loadPolicyFromFile, AuthzEngine, FileSink } = require('../dist');

const { constraints, policyVersionHash } = loadPolicyFromFile('policies/starter.yaml');
const sink = new FileSink('audit.jsonl');
const engine = new AuthzEngine({ constraints, policyVersionHash, sink, auditMode: 'best-effort' });

const input = {
  subject: { id: 'u_123', type: 'user', permissions: ['invoice:view'], attributes: { department: 'finance' } },
  action: 'invoice:approve',
  resource: { type: 'invoice', id: 'inv_456', attributes: { owner_id: 'u_999', amount: 1200, status: 'pending' } },
  environment: { request_id: 'req_demo_filesink' }
};

 (async () => {
  const out = await engine.authorize(input);
  console.log('result=', out.result);
  console.log('wrote JSONL line to audit.jsonl');
})();
