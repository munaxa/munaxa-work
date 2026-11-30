export {
  environmentSchema,
  loadEnvironment,
  loadProcessEnvironment,
  platformAuthenticationFrom,
  ConfigurationError,
} from './environment.js';
export type { Environment } from './environment.js';
export { tokenGrantsOpen, TOKEN_GRANTS_MAX_DAYS } from './grant-source.js';
export {
  readPlatformAuthentication,
  PLATFORM_AUTHENTICATION_ALGORITHMS,
} from './platform-authentication.js';
export type {
  PlatformAuthentication,
  PlatformAuthenticationAlgorithm,
  PlatformAuthenticationConfiguration,
  PlatformRevocationCheck,
  PlatformVerificationKey,
} from './platform-authentication.js';
export {
  portalEnvironmentSchema,
  loadPortalEnvironment,
  loadPortalProcessEnvironment,
} from './portal-environment.js';
export type { PortalEnvironment } from './portal-environment.js';
export { readLicensing } from './licensing.js';
export type {
  ControlPlaneConfiguration,
  Licensing,
  LicensingSource,
  LicenceFileConfiguration,
} from './licensing.js';
