import { GoogleGenAI, Type, Schema } from "@google/genai";
import { ParsedTripData, Expense } from "../types";

// Schema for Trip Parsing
const tripSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    destination: { type: Type.STRING, description: "Format: 'Bedriftsnavn, Adresse' hvis mulig, ellers bare Adresse." },
    date: { type: Type.STRING, description: "Dato for turen i format YYYY-MM-DD" },
    startTime: { type: Type.STRING, description: "Starttidspunkt HH:MM" },
    arrivalTime: { type: Type.STRING, description: "Ankomsttidspunkt HH:MM" },
    returnTime: { type: Type.STRING, description: "Returtidspunkt HH:MM" },
    purpose: { type: Type.STRING, description: "Formål med turen (Bedriftsbesøk, Kundemøte, etc)" },
    distanceKm: { type: Type.NUMBER, description: "Estimert distanse i kilometer én vei (korteste rute)" },
    durationMinutes: { type: Type.NUMBER, description: "Estimert kjøretid i minutter én vei." },
    isRoundTrip: { type: Type.BOOLEAN, description: "Standard er true. Sett til false KUN hvis brukeren sier 'en vei' eller 'ingen retur'." },
    
    // New Detour Fields
    detourAddress: { type: Type.STRING, description: "Adresse eller sted for omkjøring hvis nevnt." },
    detourReason: { type: Type.STRING, description: "Årsak til omkjøring (f.eks 'hente pakke')." },
    detourKm: { type: Type.NUMBER, description: "Ekstra distanse for omkjøringen." },
    detourIsRoundTrip: { type: Type.BOOLEAN, description: "Om omkjøringen var tur/retur (standard false)." },

    // Start location check
    startFromHome: { type: Type.BOOLEAN, description: "True hvis brukeren sier 'kjørte hjemmefra', 'fra hjemmet' etc." },

    // Expenses parsed from voice
    expenses: {
      type: Type.ARRAY,
      description: "Liste over utlegg/utgifter nevnt i teksten.",
      items: {
        type: Type.OBJECT,
        properties: {
          description: { type: Type.STRING, description: "Kort beskrivelse (f.eks 'Bom E18')" },
          amount: { type: Type.NUMBER, description: "Beløp i NOK" },
          category: { type: Type.STRING, description: "Kategori: bom, parkering, ferge eller annet" }
        },
        required: ["description", "amount", "category"]
      }
    }
  },
  required: ["destination", "date", "distanceKm", "purpose", "isRoundTrip"],
};

// Schema for simple route recalculation
const routeSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    distanceKm: { type: Type.NUMBER, description: "Distanse i km" },
    durationMinutes: { type: Type.NUMBER, description: "Kjøretid i minutter" }
  },
  required: ["distanceKm", "durationMinutes"]
};

// Schema for Receipt Parsing
const receiptSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    amount: { type: Type.NUMBER, description: "Totalbeløp på kvitteringen" },
    description: { type: Type.STRING, description: "Kort beskrivelse av utlegget" },
    category: { type: Type.STRING, description: "Kategori: bom, parkering, ferge eller annet" } 
  },
  required: ["amount", "description", "category"],
};

export const parseTripFromText = async (
  text: string,
  currentDate: string,
  startAddress: string,
  homeAddress: string
): Promise<ParsedTripData> => {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    
    const prompt = `
      Brukerens input: "${text}"
      Dagens dato: ${currentDate}
      Standard Startadresse (Jobb): ${startAddress}
      Hjemmeadresse: ${homeAddress}

      Oppgaver:
      1. Identifiser DESTINASJON (Bedriftsnavn, Adresse).
      2. Sjekk hvor turen starter. Hvis bruker sier "hjemmefra", sett startFromHome = true.
      3. Beregn distanse (km) og kjøretid (minutter) én vei basert på startsted.
      4. OMKJØRING: Hvis bruker nevner "via", "omkjøring" eller "innom":
         - Finn adressen (detourAddress).
         - Finn årsaken (detourReason).
         - Beregn ekstra km (detourKm).
         - Sett detourIsRoundTrip (standard false).
      5. Tur/Retur: Standard TRUE.
      6. UTLEGG: Hvis bruker nevner utgifter (f.eks "betalte 50kr i bom", "parkering 200", "ferge"), legg disse til i expenses-listen med beløp og kategori.
      7. Dato/Tid/Formål som vanlig.
    `;

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview", 
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: tripSchema,
      }
    });

    const jsonText = response.text;
    if (!jsonText) throw new Error("Ingen respons fra AI");

    return JSON.parse(jsonText);

  } catch (error) {
    console.error("Gemini parsing error:", error);
    return {
        destination: "",
        date: currentDate,
        distanceKm: 0,
        purpose: "Annet",
        isRoundTrip: true,
        detourKm: 0,
        startFromHome: false,
        expenses: []
    };
  }
};

export const recalculateRoute = async (start: string, destination: string): Promise<{ distanceKm: number, durationMinutes: number }> => {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    const prompt = `Beregn kjørerute (bil) fra "${start}" til "${destination}". Returner distanse i km og tid i minutter.`;
    
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: routeSchema
      }
    });

    if (!response.text) throw new Error("No response");
    return JSON.parse(response.text);
  } catch (e) {
    console.error("Error recalculating route", e);
    return { distanceKm: 0, durationMinutes: 0 };
  }
};

export const parseReceiptFromImage = async (base64Image: string): Promise<Partial<Expense>> => {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    
    const response = await ai.models.generateContent({
      model: "gemini-3-pro-preview",
      contents: [
        {
          inlineData: {
            mimeType: "image/jpeg",
            data: base64Image
          }
        },
        {
          text: "Analyser denne kvitteringen. Finn beløp, hva det gjelder, og kategoriser som bom, parkering, ferge eller annet."
        }
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: receiptSchema
      }
    });

    const jsonText = response.text;
    if (!jsonText) throw new Error("Ingen respons fra AI");
    
    const data = JSON.parse(jsonText);
    
    // Normalize category
    let category: any = 'annet';
    const rawCat = (data.category || '').toLowerCase();
    if (rawCat.includes('bom')) category = 'bom';
    else if (rawCat.includes('parkering')) category = 'parkering';
    else if (rawCat.includes('ferge')) category = 'ferge';

    return {
        amount: data.amount,
        description: data.description,
        category: category
    };
  } catch (error) {
    console.error("Gemini receipt parsing error:", error);
    throw error;
  }
};