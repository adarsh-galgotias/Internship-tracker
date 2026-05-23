import * as dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

import { sendVerificationEmail } from '../server/services/email.service';

async function testEmail() {
  console.log('Sending test verification email to: aroramanas07@gmail.com');
  const success = await sendVerificationEmail('aroramanas07@gmail.com', 'Manas Arora', 'test-token-123456');
  if (success) {
    console.log('✅ Test email sent successfully!');
  } else {
    console.error('❌ Test email sending failed! Check SMTP debug logs above.');
  }
}

testEmail().catch(err => {
  console.error('Fatal test error:', err);
});
