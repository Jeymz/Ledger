const { AuthzEngine } = require('../dist');

const constraints = [
  {
    id: 'deny_non_finance_invoice_approve',
    description: 'Only finance can approve invoices',
    applies_to: { action: 'invoice:approve', resource_type: 'invoice' },
    when: { op: '!=', left: { path: 'subject.attributes.department' }, right: { value: 'finance' } },
    deny_reason: 'SUBJECT_NOT_FINANCE',
  },
];

const engine = new AuthzEngine({ constraints, policyVersionHash: 'sha256:test' });
const input = {
  subject: { id: 'u_777', type: 'user', permissions: ['invoice:approve'], attributes: { department: 'sales' } },
  action: 'invoice:approve',
  resource: { type: 'invoice', id: 'inv_789', attributes: { owner_id: 'u_999', amount: 500, status: 'pending' } },
};

 (async () => {
  const out = await engine.authorize(input);
  console.log('result=', out.result);
  console.log('violations=', out.decision.violations.map(v => v.constraint_id));
})();
