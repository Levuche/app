/**
 * What memberships ask of a newer Buildbase (#382, #385): `skipTrial` on a
 * checkout, so nobody gets a second free trial, and `mandatory` on an email,
 * so a notice about what a member pays reaches someone who unsubscribed from
 * news. Relative imports only, for the sites Worker.
 */
export interface MemberExtrasEnv {
  /**
   * "on" once the environment's Buildbase takes both. One that doesn't
   * refuses the whole checkout or email for them.
   */
  MEMBERSHIP_EXTRAS?: string;
}

export const memberExtrasOn = (env: MemberExtrasEnv) =>
  env.MEMBERSHIP_EXTRAS?.trim() === 'on';
