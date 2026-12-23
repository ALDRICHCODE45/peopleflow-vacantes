/**
 * Copy guards for the page sources (odd/tasks/static-marketing-site.md): L14 (no «para personas»), L16 (who contacts
 * talent candidates, no automatic matching, no «cualquier empresa»), L22 (`/` has no job-seeker content).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..');

/** Source without block comments, so doc comments that describe the rules do not trip them. */
function read(path: string): string {
  return readFileSync(join(SRC, path), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<!--[\s\S]*?-->/g, '');
}

function readDir(dir: string): string {
  return readdirSync(join(SRC, dir))
    .filter((name) => name.endsWith('.astro'))
    .map((name) => read(join(dir, name)))
    .join('\n');
}

const shared = ['components/PageHero.astro', 'components/ClosingCta.astro', 'components/PipelineStage.astro']
  .map(read)
  .join('\n');
const employer = [read('pages/index.astro'), readDir('components/home')].join('\n');
const candidate = read('pages/candidatos.astro');
const talent = [read('pages/talento.astro'), readDir('components/talento')].join('\n');
const nav = read('lib/nav.ts');
const everything = [shared, employer, candidate, talent, nav].join('\n');

describe('copy rules', () => {
  it('never labels an audience «para personas» (L14)', () => {
    expect(everything).not.toMatch(/para personas/i);
  });

  it('never says «cualquier empresa» about who sees a CV (L16)', () => {
    expect(everything).not.toMatch(/cualquier empresa/i);
  });

  it('keeps `/` employer-only: no job-seeker paths or copy (L22)', () => {
    for (const forbidden of [/\/candidatos/, /\/talento/, /Deja tu CV/i, /Busca(r)? empleo/i, /Talento PeopleFlow/, /Sube tu CV/i]) {
      expect(employer).not.toMatch(forbidden);
    }
  });

  it('names who can contact talent candidates exactly as the owner chose (L16)', () => {
    expect(talent).toContain('reclutadores de PeopleFlow y de empresas que trabajan con nosotros');
    expect(talent).toContain('cuando aparezca una vacante para tu perfil');
  });

  it('says recruiters «podrán contactarte», never the firmer «te contactan» (L16, T6e)', () => {
    expect(everything).not.toMatch(/te contactan/i);
    for (const source of [candidate, talent, nav]) expect(source).toMatch(/podrán contactarte/i);
  });

  it('does not promise automatic matching on /talento (L16)', () => {
    expect(talent).not.toMatch(/te encontramos (el|un) empleo|algoritmo|match/i);
  });

  it('keeps «Mereces ser encontrado» (L16)', () => {
    expect(talent).toContain('Mereces ser encontrado.');
  });

  it('cross-links the two job-seeking pages to each other (L12)', () => {
    expect(candidate).toMatch(/href="\/talento"/);
    expect(talent).toMatch(/href="\/candidatos"/);
  });

  it('sends every talent upload CTA through the configured URL, never a hard-coded talento host', () => {
    expect(talent).not.toMatch(/talento\.staging\.peopleflow\.tech/);
    expect(talent).toContain('config.talentUploadUrl');
  });
});

describe('L39: job paths are labelled «Con registro» / «Sin registro», never «tu cuenta»', () => {
  it('no page or nav copy says «tu cuenta»', async () => {
    const { readFileSync } = await import('node:fs');
    const files = ['src/lib/nav.ts', 'src/pages/index.astro', 'src/pages/candidatos.astro', 'src/pages/talento.astro', 'src/pages/404.astro'];
    for (const file of files) {
      const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/^\s*\*.*$/gm, '');
      expect(code, file).not.toMatch(/tu cuenta/i);
    }
  });
  it('the two paths carry symmetric labels', async () => {
    const { readFileSync } = await import('node:fs');
    const nav = readFileSync('src/lib/nav.ts', 'utf8');
    expect(nav).toContain("tag: 'Con registro'");
    expect(nav).toContain("tag: 'Sin registro'");
  });
});


describe('mocks and claims match the product (ui-audit-fixes S1, #23)', () => {
  // CSS percentages live in <style>; only markup and data are copy.
  const copy = (source: string) => source.replace(/<style>[\s\S]*?<\/style>/g, '');

  it('`/` claims no AI, percentage scores, interview calendar, offers or comment threads', () => {
    for (const forbidden of [/\bIA\b/, /scoring/i, /score: '\d+ ?%'/, /Agendada/i, /\b\d{1,2}:\d{2}\b/, /Oferta (enviada|aceptada)/i, /comentarios/i, /−68/]) {
      expect(copy(employer)).not.toMatch(forbidden);
    }
  });

  it('`/` names the pipeline stages the product creates', () => {
    expect(copy(employer)).not.toMatch(/'(Nueva vacante|Entrevista|Contratado)', (foot|color)|title: '(Nueva vacante|Entrevista|Contratado)'/);
    for (const stage of ['Nuevos', 'Screening', 'En proceso', 'Placement']) expect(employer).toContain(`title: '${stage}'`);
    expect(employer).toMatch(/Obligatorios \d\/\d/);
  });

  it('`/candidatos` shows only the application statuses a candidate sees', () => {
    expect(candidate).not.toMatch(/En revisión|text: 'Postulada'|Próximo paso|Conoce la etapa|la etapa de cada proceso|Empresa de ejemplo/);
    for (const status of ['Enviada', 'En proceso', 'Cerrada']) expect(candidate).toContain(`text: '${status}'`);
  });
});
