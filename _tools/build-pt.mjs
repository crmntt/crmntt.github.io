// bun _tools/build-pt.mjs — writes pt/index.html, the Portuguese page. It is index.html with a Portuguese head;
// the script in the page picks its language from the address. Run it after every change to index.html.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const root = join(import.meta.dir, '..');
let s = readFileSync(join(root, 'index.html'), 'utf8');
const swap = (a, b) => { if (s.split(a).length !== 2) throw new Error('expected once: ' + a); s = s.replace(a, b); };
swap('<html lang="en">', '<html lang="pt-BR">');
swap(`<meta name="description" content="crmntt's workshop: a pegboard marble run of small browser games and toys. Drop a ball, or rebuild the track.">`,
  `<meta name="description" content="A oficina do crmntt: uma pista de bolinhas num quadro perfurado, feita de pequenos jogos e brinquedos para o navegador. Solte uma bola ou remonte a pista.">`);
swap('<link rel="canonical" href="https://carminatti.dev/">', '<link rel="canonical" href="https://carminatti.dev/pt/">');
swap('<meta property="og:description" content="A pegboard marble run of small browser games and toys. Drop a ball, or rebuild the track.">',
  '<meta property="og:description" content="Uma pista de bolinhas num quadro perfurado, feita de pequenos jogos e brinquedos para o navegador. Solte uma bola ou remonte a pista.">\n<meta property="og:locale" content="pt_BR">');
swap('<meta property="og:url" content="https://carminatti.dev/">', '<meta property="og:url" content="https://carminatti.dev/pt/">');
mkdirSync(join(root, 'pt'), { recursive: true });
writeFileSync(join(root, 'pt', 'index.html'), s);
console.log('pt/index.html written');
