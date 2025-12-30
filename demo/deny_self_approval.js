const { loadPolicyFromFile, AuthzEngine } = require('../dist');

const { constraints, policyVersionHash } = loadPolicyFromFile('policies/starter.yaml');
const engine = new AuthzEngine({ constraints, policyVersionHash });

const subject = { id: 'u_123', type: 'user', permissions: ['invoice:view', 'invoice:approve'], attributes: { department: 'finance' } };
const resource = { type: 'invoice', id: 'inv_456', attributes: { owner_id: 'u_123', amount: 1200, status: 'pending' } };

(async () => {
	const out = await engine.authorize({ subject, action: 'invoice:approve', resource });
	console.log('result=', out.result);
	console.log('violations=', out.decision.violations.map(v => v.deny_reason));
})();
