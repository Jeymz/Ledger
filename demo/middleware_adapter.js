// Minimal middleware-style adapter demonstration without external frameworks.
const { loadPolicyFromFile, AuthzEngine, ConsoleSink } = require('../dist');

// Initialize engine once at app startup
const { constraints, policyVersionHash } = loadPolicyFromFile('policies/starter.yaml');
const engine = new AuthzEngine({ constraints, policyVersionHash, sink: new ConsoleSink(), auditMode: 'strict' });

// Fake request pipeline
function authorizeInvoiceApprove(req) {
  const subject = {
    id: req.user.id,
    type: 'user',
    permissions: req.user.permissions,
    attributes: req.user.attributes,
  };
  const resource = {
    type: 'invoice',
    id: req.invoice.id,
    attributes: req.invoice.attributes,
  };
  // authorize is async now
  return engine.authorize({ subject, action: 'invoice:approve', resource, environment: { request_id: req.id } })
    .then(({ result, decision }) => {
      if (result === 'deny') {
        const err = new Error('Forbidden');
        err.decision_id = decision.decision_id;
        err.violations = decision.violations;
        throw err;
      }
      return decision.decision_id; // return id on success for tracing
    });
}

// Demo usage
function runDemo() {
  const req1 = {
    id: 'req_mw_1',
    user: { id: 'u_123', permissions: ['invoice:view'], attributes: { department: 'finance' } },
    invoice: { id: 'inv_456', attributes: { owner_id: 'u_999', amount: 1200, status: 'pending' } },
  };

  authorizeInvoiceApprove(req1)
    .then(decisionId => console.log('allowed, decision_id=', decisionId))
    .catch(e => {
      console.log('denied, decision_id=', e.decision_id);
      console.log('violations=', ((e.violations || []).map(v => v.deny_reason)));
    });
}

runDemo();
