import type { Config } from '../config.js';
import type { SecretBox } from '../secret-box.js';

import { AccessSource } from './access-source.js';
import { BioStarSource } from './biostar-source.js';
import { DatabaseSource } from './database-source.js';
import { SourceError, type Source } from './source.js';
import { ZkBioSource } from './zkbio-source.js';

/**
 * The source the settings point at. Matrix COSEC and Keytech are shown on the settings page as
 * "coming later": their APIs are not published, so they wait for a customer's system to build
 * against (15 Dec 2026).
 */
export const makeSource = (config: Config, box: SecretBox): Source => {
  const zone = config.sync.zone;
  switch (config.source) {
    case 'database':
      return config.database.engine === 'access'
        ? new AccessSource(config.database, box.open(config.database.accessPassword), zone)
        : new DatabaseSource(config.database, box.open(config.database.password), zone);
    case 'zkbio':
      return new ZkBioSource(config.web, box.open(config.web.password), zone);
    case 'biostar2':
      return new BioStarSource(config.web, box.open(config.web.password));
    default:
      throw new SourceError('source.later');
  }
};
