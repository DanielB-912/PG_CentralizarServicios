const normalizeSpecialty = (str: string): string =>
  str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(ing|lic|tecnico|tecnica|de|en|y)\b/g, ' ')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const SPECIALTY_ROOTS: Record<string, string[]> = {
  sistemas: ['sistema', 'software', 'computo', 'computacion', 'redes', 'programacion', 'pc', 'soporte tecnico', 'informatica'],
  electronica: ['electronica', 'automatizacion', 'arduino', 'plc', 'robotica'],
  arquitectura: ['arquitectura', 'arquitecto', 'diseno de interiores', 'interiorismo', 'plano', 'maqueta'],
  civil: ['civil', 'construccion', 'supervision de obras', 'estructuras', 'hormigon'],
  plomeria: ['plomero', 'plomeria', 'tuberia', 'gasfiteria', 'gaseria', 'gasista', 'fontanero', 'fuga', 'agua', 'gas'],
  electricidad: ['electrico', 'electricista', 'electricidad', 'luz', 'cableado', 'enchufe', 'cortocircuito'],
  albanileria: ['albanil', 'albanileria', 'construccion', 'obra', 'muro', 'ladrillo', 'cemento'],
  pintura: ['pintor', 'pintura', 'acabados', 'barniz', 'pintar'],
  carpinteria: ['carpintero', 'carpinteria', 'muebles', 'madera', 'ropero', 'puerta'],
  cerrajeria: ['cerrajero', 'cerrajeria', 'llave', 'chapa', 'candado'],
  multiservicio: ['multiservicio', 'arreglos generales', 'mantenimiento', 'hogar', 'faztudo', 'manitas'],
  jardineria: ['jardinero', 'jardineria', 'paisajismo', 'pasto', 'plantas', 'poda'],
  climatizacion: ['climatizacion', 'refrigeracion', 'aire acondicionado', 'hvac', 'refrigerador'],
  mecanica: ['mecanico', 'mecanica', 'auxilio vehicular', 'auto', 'motor', 'frenos'],
  limpieza: ['limpieza', 'desinfeccion', 'aseo', 'profunda'],
  contabilidad: ['contabilidad', 'contador', 'auditoria', 'finanzas', 'impuestos', 'balance'],
  legal: ['legal', 'abogado', 'abogacia', 'juridica', 'asesoria', 'leyes', 'contrato'],
  diseno: ['diseno grafico', 'marketing digital', 'logo', 'publicidad', 'redes sociales']
};

export const isEspecialidadMatch = (
  solicitudTipo: string | undefined | null,
  tecnicoEspecialidad: string | undefined | null
): boolean => {
  if (!solicitudTipo || !tecnicoEspecialidad) return false;

  const sol = normalizeSpecialty(solicitudTipo);
  const tec = normalizeSpecialty(tecnicoEspecialidad);

  if (!sol || !tec || tec === 'general') return false;

  if (sol.includes(tec) || tec.includes(sol)) return true;

  for (const key in SPECIALTY_ROOTS) {
    const terms = SPECIALTY_ROOTS[key];
    const matchSol = terms.some(t => sol.includes(t));
    const matchTec = terms.some(t => tec.includes(t));
    if (matchSol && matchTec) return true;
  }

  return false;
};
