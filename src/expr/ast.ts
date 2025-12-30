export type PathNode = { path: string };
export type ValueNode = { value: unknown };

export type EqExpr = { op: "=="; left: PathNode | ValueNode; right: PathNode | ValueNode };
export type NeExpr = { op: "!="; left: PathNode | ValueNode; right: PathNode | ValueNode };
export type AndExpr = { op: "and"; args: readonly Expression[] };
export type OrExpr = { op: "or"; args: readonly Expression[] };
export type NotExpr = { op: "not"; arg: Expression };
export type InExpr = { op: "in"; left: PathNode | ValueNode; right: PathNode | ValueNode };

export type Expression = EqExpr | NeExpr | AndExpr | OrExpr | NotExpr | InExpr;
