/**
 * Where this portal is served on the Work host.
 *
 * A path rather than a host of its own because Identity's session cookie is `__Host-`: it is sent
 * only to the host that set it, so the portal has to live beside `/api/auth/*` on the Work host.
 * `next.config.mjs` and every absolute link read this one constant.
 */
export const BASE_PATH = '/team';
