import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {validate} from '../server/forms.js';
import {consent} from '../server/settings.js';

const migration = name => readFileSync(new URL('../migrations/' + name, import.meta.url),'utf8');

test('the consent migration preserves the original newsletter evidence and registration records', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(migration('0005_registrations.sql'));
    db.exec(migration('0006_newsletter_consent.sql'));
    db.exec(`INSERT INTO registrations VALUES ('r','samples','hash','fingerprint','encrypted','active','request','when','v1','accepted','en',NULL,NULL,'due','updated');
      INSERT INTO newsletter_consent_requests VALUES ('n','hash','when','newsletter-private-access','es','accepted','v1','field','value','ciphertext','mac');`);
    const tables = ['registrations','newsletter_consent_requests'];
    const snapshot = () => tables.map(table => db.prepare('SELECT * FROM '+table).all());
    const before = snapshot();
    db.exec(migration('0015_consent_languages.sql'));
    assert.deepEqual(snapshot(),before);
    for (const language of ['ca','es','en']) {
      assert.equal(validate({email:'subscriber@example.test',language,consent:true,token:'test-token',requestId:crypto.randomUUID()},'subscribe').language,language);
      db.prepare('INSERT INTO newsletter_consent_requests VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(language,'subject','when','newsletter-private-access',language,consent[language].subscribe,'v2','field','value','ciphertext','mac');
      assert.deepEqual({...db.prepare('SELECT language,consent_text,policy_version FROM newsletter_consent_requests WHERE request_id=?').get(language)},
        {language,consent_text:consent[language].subscribe,policy_version:'v2'});
    }
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  } finally { db.close(); }
});
