// Compte rendu des tests et de la couverture en Markdown, à partir des fichiers produits par `npm run test:ci`.
// En CI, la sortie est ajoutée au résumé du run GitHub Actions ($GITHUB_STEP_SUMMARY).
import { existsSync, readFileSync } from 'node:fs';
import { relative } from 'node:path';

const TESTS = 'reports/tests.json';
const COVERAGE = 'coverage/git-watch/coverage-summary.json';
const read = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null);
const out = [];

const tests = read(TESTS);
out.push('## Tests', '');
if (!tests) {
  out.push("Aucun résultat : les tests ne se sont pas lancés (voir les logs de l'étape).");
} else {
  out.push(
    `${tests.success ? '✅' : '❌'} **${tests.numPassedTests} / ${tests.numTotalTests}** tests réussis`,
    '',
    '| Réussis | Échoués | Ignorés |',
    '|---:|---:|---:|',
    `| ${tests.numPassedTests} | ${tests.numFailedTests} | ${tests.numPendingTests + tests.numTodoTests} |`,
  );
  // Fichiers en échec : tests ratés, ou fichier qui n'a pas pu s'exécuter.
  const failed = tests.testResults.filter((file) => file.status === 'failed');
  if (failed.length) out.push('', '### Échecs', '');
  for (const file of failed) {
    const name = relative(process.cwd(), file.name);
    const cases = file.assertionResults.filter((test) => test.status === 'failed');
    if (!cases.length) out.push(`- \`${name}\` : ${file.message.split('\n')[0]}`);
    for (const test of cases) out.push(`- \`${name}\` : ${test.fullName}`);
  }
}

const coverage = read(COVERAGE);
out.push('', '## Couverture', '');
if (!coverage) {
  out.push('Pas de rapport de couverture (il n’est pas produit quand un test échoue).');
} else {
  const { total, ...files } = coverage;
  const labels = { lines: 'Lignes', statements: 'Instructions', functions: 'Fonctions', branches: 'Branches' };
  out.push('| Mesure | Couverture | Détail |', '|---|---:|---:|');
  for (const [key, label] of Object.entries(labels)) {
    out.push(`| ${label} | ${total[key].pct} % | ${total[key].covered} / ${total[key].total} |`);
  }
  const weakest = Object.entries(files)
    .filter(([, data]) => data.lines.pct < 100)
    .sort(([, a], [, b]) => a.lines.pct - b.lines.pct)
    .slice(0, 10);
  if (weakest.length) {
    out.push('', '### Fichiers les moins couverts', '', '| Fichier | Lignes | Branches |', '|---|---:|---:|');
    for (const [path, data] of weakest) {
      out.push(`| \`${relative(process.cwd(), path)}\` | ${data.lines.pct} % | ${data.branches.pct} % |`);
    }
  }
}

console.log(out.join('\n'));
