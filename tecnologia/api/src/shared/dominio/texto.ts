/** Minúsculas y sin tildes, para buscar «Maria» y encontrar «María». */
export const normalizar = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
