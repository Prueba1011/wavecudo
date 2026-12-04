// The three search queries, the article filter, and the extraction schema and prompt of the scrape (Spanish, like the articles).

export const QUERIES = ["Piura inundación calles agua", "Piura aniego avenida agua empozada", "Castilla Piura agua estancada calles"];

const PLACE_WORDS = /piura|castilla|veintiseis de octubre|26 de octubre/i;
const WATER_WORDS = /agua|inund|aniego|anega|empoz|estanc|lluvi|cuenca ciega|bombeo|motobomba|dren|seca/i;

export function plain(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** An article is kept when its title or summary names Piura, Castilla or Veintiséis de Octubre and water. */
export function keepArticle(title: string, summary: string): boolean {
  const text = plain(`${title} ${summary}`);
  return PLACE_WORDS.test(text) && WATER_WORDS.test(text);
}

export const EXTRACT_SCHEMA = {
  type: "object",
  properties: {
    fecha_publicacion: { type: "string", description: "Fecha de la nota, AAAA-MM-DD" },
    lugares: {
      type: "array",
      items: {
        type: "object",
        properties: {
          lugar: { type: "string", description: "Calle, cruce, urbanización o asentamiento tal como lo nombra la nota" },
          distrito: { type: "string", enum: ["Piura", "Castilla", "Veintiséis de Octubre", "otro"] },
          estado: { type: "string", enum: ["con agua", "ya seco"] },
          profundidad_cm: { type: ["number", "null"], description: "Solo si la nota da una medida o una referencia clara (tobillo ~12, rodilla ~50, cintura ~100)" },
          fecha: { type: ["string", "null"], description: "Día en que se vio, AAAA-MM-DD, si la nota lo dice" },
          cita: { type: "string", description: "Frase corta y literal de la nota que lo dice (máximo 200 caracteres)" },
        },
        required: ["lugar", "distrito", "estado", "cita"],
      },
    },
  },
  required: ["lugares"],
};

export const EXTRACT_PROMPT =
  "Extrae cada lugar concreto de las ciudades de Piura, Castilla o Veintiséis de Octubre (Perú) donde la nota dice que hay agua en la calle " +
  "(inundación, aniego, agua empozada o estancada) o que el agua ya se secó o se drenó. Un lugar por calle, cruce o urbanización. " +
  "Deja fuera otros distritos o pueblos (Tambogrande, Sullana, Catacaos, Cura Mori, La Arena, La Unión, Chulucanas, Talara, Paita, etc.) " +
  'y las menciones vagas como "el centro de la ciudad" o "varias calles". La cita debe copiar las palabras de la nota. ' +
  "Si la nota no dice la profundidad, deja profundidad_cm en null. Si no hay ningún lugar, devuelve una lista vacía.";
