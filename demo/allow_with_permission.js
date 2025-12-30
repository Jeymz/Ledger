const { loadPolicyFromFile, AuthzEngine } = require('../dist');

const { constraints, policyVersionHash } = loadPolicyFromFile('policies/starter.yaml');
const engine = new AuthzEngine({ constraints, policyVersionHash });

const input = {
  subject: { id: 'u_123', type: 'user', permissions: ['invoice:view', 'invoice:approve'], attributes: { department: 'finance' } },
  action: 'invoice:approve',
  resource: { type: 'invoice', id: 'inv_456', attributes: { owner_id: 'u_999', amount: 1200, status: 'pending' } },
};

(async () => {
  const out = await engine.authorize(input);
  console.log('result=', out.result);
  console.log('violations=', out.decision.violations);
})();
