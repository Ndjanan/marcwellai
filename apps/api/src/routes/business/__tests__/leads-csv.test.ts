import { describe, expect, it } from 'vitest';
import { csvCell, leadsToCsv } from '../leads';

describe('export CSV des prospects', () => {
  it('neutralise les formules Excel venant d\'un visiteur', () => {
    for (const v of ['=1+1', '+237600', '-2', '@SUM(A1)']) expect(csvCell(v).startsWith('"\'')).toBe(true);
  });
  it('double les guillemets et aplatit les retours à la ligne', () => {
    expect(csvCell('dit "oui"\nok')).toBe('"dit ""oui"" ok"');
  });
  it('produit un en-tête français, un BOM et les libellés de statut/offre', () => {
    const csv = leadsToCsv([{ created_at: '2026-12-01T10:30:00Z', name: 'Paul', shop_name: 'Salon X', activity: 'Coiffure', whatsapp: '+237677123456', need: 'Démo', offer: 'Assistant WhatsApp', source: 'site_form', status: 'demo_sent', availability: null, notes: null }]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"Date","Nom","Commerce"');
    expect(csv).toContain('"Assistant WhatsApp"');
    expect(csv).toContain('"Démo envoyée"');
    expect(csv).toContain('"Formulaire du site"');
  });
});
