// Laeuft nur in GitHub Actions: traegt den eigenen Repo-Namen als Update-Quelle ein,
// damit auch Forks ihre Releases und Updates selbst veroeffentlichen.
const fs = require('fs');
const repo = process.env.GITHUB_REPOSITORY; // "besitzer/name"
if (!repo) { console.log('GITHUB_REPOSITORY nicht gesetzt - nichts zu tun.'); process.exit(0); }
const [owner, name] = repo.split('/');
const p = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const tag = process.env.GITHUB_REF_NAME || '';
if (/^v\d/.test(tag) && tag !== 'v' + p.version) {
  console.error(`FEHLER: Tag "${tag}" passt nicht zur Version "${p.version}" in package.json.`);
  console.error('Setze die Version in package.json auf denselben Wert wie den Tag und versuche es erneut.');
  process.exit(1);
}
p.build.publish = [{ provider: 'github', owner, repo: name, releaseType: 'release' }];
fs.writeFileSync('package.json', JSON.stringify(p, null, 2) + '\n');
console.log('Update-Quelle:', owner + '/' + name);
