const { AuthzEngine } = require('../dist');

class ThrowSink { emit() { throw new Error('sink failure'); } }

const engine = new AuthzEngine({ constraints: [], policyVersionHash: 'sha256:test', sink: new ThrowSink(), auditMode: 'strict' });
 (async () => {
	const out = await engine.authorize({ subject: { id: 'u', type: 'user' }, action: 'any', resource: { type: 'invoice', id: 'x' } });
	console.log('result=', out.result);
	console.log('errors=', out.decision.evaluation.errors);
})();
