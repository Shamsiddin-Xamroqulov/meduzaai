export type AuthRole = 'SUPER_ADMIN' | 'HOSPITAL_ADMIN' | 'DOCTOR';

export type AuthUserContext = {
  userId: string;
  role: AuthRole;
  hospitalId?: string | null;
};
