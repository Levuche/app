import { siteAddress } from '../handle';
import { appUrl } from '../site';
import { emailConfig } from '../transactional-email';
import type { MailSettings } from './service-mails';

/** How the app sends an order's emails (#395); off without the org's key. */
export const serviceMail = (): MailSettings => ({
  config: emailConfig(),
  appUrl,
  pageAddress: siteAddress,
});
