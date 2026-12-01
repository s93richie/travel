export const memberRoles=["admin","edit","view"] as const;
export type MemberRole=typeof memberRoles[number];
export type ProjectRole="owner"|MemberRole;

export const roleLabels:Record<ProjectRole,string>={
  owner:"站長",
  admin:"專案管理員",
  edit:"團員・可共編",
  view:"團員・僅查看",
};

export type ProjectMember={
  id:string;
  email:string;
  nickname:string;
  role:MemberRole;
  joined:boolean;
};

export type SiteAccount={
  userId:string;
  email:string;
  displayName:string;
};
