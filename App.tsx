import React, { useState, useEffect, useRef } from 'react';
import { Settings as SettingsIcon, Home, Send, Archive, Trash2, DollarSign, Download, User, Building2, Car, Upload, Database, Info, MapPin } from 'lucide-react';
import { Trip, Settings, Detour } from './types';
import VoiceRecorder from './components/VoiceRecorder';
import TripList from './components/TripList';
import EditTripModal from './components/EditTripModal';
import { parseTripFromText } from './services/geminiService';

// Default Settings
const DEFAULT_SETTINGS: Settings = {
  defaultStartAddress: "Konsmogarden 4, 4525 Konsmo",
  defaultHomeAddress: "",
  accountantEmail: "vismae@ebilag.com",
  defaultPurpose: "Bedriftsbesøk",
  reportIntervalMonths: 2,
  perKmRate: 3.50,
  employeeName: "",
  employeeId: "",
  companyName: "Ki-Resepsjonen",
  companyOrgNumber: "",
  carRegistrationNumber: ""
};

const App: React.FC = () => {
  // State
  const [view, setView] = useState<'home' | 'history' | 'expenses' | 'settings'>('home');
  
  const [trips, setTrips] = useState<Trip[]>(() => {
    const saved = localStorage.getItem('trips');
    if (!saved) return [];
    try {
      const parsed = JSON.parse(saved);
      return parsed.map((t: any) => ({
        ...t,
        expenses: Array.isArray(t.expenses) ? t.expenses : []
      }));
    } catch (e) {
      return [];
    }
  });

  const [settings, setSettings] = useState<Settings>(() => {
    const saved = localStorage.getItem('settings');
    // Merge with defaults to ensure new fields (employeeName/Id) exist if loading old settings
    return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : DEFAULT_SETTINGS;
  });

  // UI State
  const [isProcessing, setIsProcessing] = useState(false);
  const [editingTrip, setEditingTrip] = useState<Partial<Trip> | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  
  // Persistence
  useEffect(() => {
    localStorage.setItem('trips', JSON.stringify(trips));
  }, [trips]);

  useEffect(() => {
    localStorage.setItem('settings', JSON.stringify(settings));
  }, [settings]);

  // Handlers
  const handleVoiceTranscript = async (text: string) => {
    setIsProcessing(true);
    try {
      const today = new Date().toISOString().split('T')[0];
      const parsedData = await parseTripFromText(
          text, 
          today, 
          settings.defaultStartAddress, 
          settings.defaultHomeAddress
      );

      // Default roundtrip to true unless explicitly false from AI
      const isRoundTrip = parsedData.isRoundTrip !== false;
      
      // Determine Start Address
      const startAddress = parsedData.startFromHome && settings.defaultHomeAddress 
          ? settings.defaultHomeAddress 
          : settings.defaultStartAddress;

      // Construct Detour Object
      let detour: Detour | undefined = undefined;
      if (parsedData.detourAddress || parsedData.detourKm) {
          detour = {
              active: true,
              address: parsedData.detourAddress || '',
              reason: parsedData.detourReason || '',
              distanceKm: parsedData.detourKm || 0,
              isRoundTrip: parsedData.detourIsRoundTrip || false
          };
      }
      
      // Map parsed expenses
      const parsedExpenses = (parsedData.expenses || []).map(e => ({
          id: crypto.randomUUID(),
          description: e.description,
          amount: e.amount,
          category: e.category as any,
          receiptImage: undefined // Explicitly undefined, will trigger missing receipt UI
      }));

      // Calculate initial return time logic based on round trip
      let calculatedReturnTime = parsedData.returnTime;
      if (!calculatedReturnTime && isRoundTrip && parsedData.startTime && parsedData.durationMinutes) {
          // If no specific return time parsed, but we have duration:
          // Start + (Duration * 2) + 60 mins buffer
          const [h, m] = parsedData.startTime.split(':').map(Number);
          const date = new Date();
          date.setHours(h, m + (parsedData.durationMinutes * 2) + 60);
          calculatedReturnTime = date.toTimeString().slice(0, 5);
      }

      const draftTrip: Partial<Trip> = {
        date: parsedData.date || today,
        startAddress: startAddress,
        destinationAddress: parsedData.destination,
        distanceKm: parsedData.distanceKm,
        durationMinutes: parsedData.durationMinutes,
        detour: detour,
        startTime: parsedData.startTime,
        arrivalTime: parsedData.arrivalTime,
        returnTime: calculatedReturnTime,
        purpose: parsedData.purpose || settings.defaultPurpose,
        isRoundTrip: isRoundTrip, 
        expenses: parsedExpenses
      };

      setEditingTrip(draftTrip);
      setShowEditModal(true);
    } catch (error) {
      console.error(error);
      alert("Kunne ikke tolke kjøreturen. Prøv igjen eller legg inn manuelt.");
    } finally {
      setIsProcessing(false);
    }
  };

  const saveTrip = (trip: Trip) => {
    setTrips(prev => {
      // Check if it's an update or new
      const index = prev.findIndex(t => t.id === trip.id);
      if (index >= 0) {
        const updated = [...prev];
        updated[index] = trip;
        return updated;
      }
      return [trip, ...prev];
    });
    setShowEditModal(false);
    setEditingTrip(null);
  };

  const deleteTrip = (id: string) => {
    if (confirm("Er du sikker på at du vil slette denne turen?")) {
      setTrips(prev => prev.filter(t => t.id !== id));
    }
  };

  const handleEditTrip = (trip: Trip) => {
      setEditingTrip(trip);
      setShowEditModal(true);
  };

  const addManualTrip = () => {
    setEditingTrip({
      date: new Date().toISOString().split('T')[0],
      startAddress: settings.defaultStartAddress,
      purpose: settings.defaultPurpose,
      isRoundTrip: true, // Default to true
      expenses: []
    });
    setShowEditModal(true);
  };
  
  const calculateTotalKm = (t: Trip) => {
    const base = t.distanceKm || 0;
    const baseMultiplier = t.isRoundTrip ? 2 : 1;
    
    let detourTotal = 0;
    if (t.detour && t.detour.active) {
        detourTotal = t.detour.distanceKm * (t.detour.isRoundTrip ? 2 : 1);
    }
    
    return (base * baseMultiplier) + detourTotal;
  };

  const sendReport = () => {
    // Employee Header for Email
    const employeeHeader = `KJØREBOK RAPPORT\n` +
                           `Firma: ${settings.companyName || 'Ikke oppgitt'} (Org: ${settings.companyOrgNumber || '-'})\n` +
                           `Ansatt: ${settings.employeeName || 'Ikke oppgitt'} (Ansattnr: ${settings.employeeId || '-'})\n` +
                           `Bil: ${settings.carRegistrationNumber || 'Ikke oppgitt'}\n` +
                           `Periode: ${new Date().toLocaleDateString('no-NO')}\n\n` +
                           `----------------------------------------\n\n`;

    const headers = "Dato,Start,Destinasjon,Formål,Base Km,Tur/Retur,Omkjøring(Adresse/Grunn/Km),Totalt Km,Starttid,Returtid,Utlegg Kr\n";
    const csvContent = trips.map(t => {
      const expenseTotal = t.expenses.reduce((sum, e) => sum + e.amount, 0);
      const totalKm = calculateTotalKm(t);
      
      let detourString = "";
      if (t.detour && t.detour.active) {
          detourString = `${t.detour.address} (${t.detour.reason}) - ${t.detour.distanceKm}km`;
      }
      
      return `${t.date},"${t.startAddress}","${t.destinationAddress}","${t.purpose}",${t.distanceKm},${t.isRoundTrip ? 'Ja' : 'Nei'},"${detourString}",${totalKm},${t.startTime},${t.returnTime || ''},${expenseTotal}`;
    }).join("\n");

    const expenseHeaders = "\n\nUTLEGG DETALJER\nDATO,TUR (DESTINASJON),BESKRIVELSE,KATEGORI,BELØP\n";
    const allExpenses = trips.flatMap(t => 
        t.expenses.map(e => ({
            date: t.date,
            destination: t.destinationAddress,
            ...e
        }))
    );
    
    const expenseContent = allExpenses.map(e => 
        `${e.date},"${e.destination}","${e.description}",${e.category},${e.amount}`
    ).join("\n");

    const fullBody = encodeURIComponent(employeeHeader + headers + csvContent + expenseHeaders + expenseContent);
    const subject = encodeURIComponent(`Kjørebok - ${settings.employeeName || 'Rapport'} - ${new Date().toLocaleDateString('no-NO')}`);
    
    window.location.href = `mailto:${settings.accountantEmail}?subject=${subject}&body=${fullBody}`;
  };

  const exportExcel = () => {
    // Header information for the CSV file
    const metaRows = 
        `Firma;${settings.companyName || ''};;Org.nr;${settings.companyOrgNumber || ''};\n` +
        `Ansatt;${settings.employeeName || ''};;Ansattnr;${settings.employeeId || ''};\n` +
        `Bil;${settings.carRegistrationNumber || ''};;;;\n` +
        `;;;;;\n`;

    // Creating a CSV with semicolon separator which is standard for Norwegian Excel
    const headers = "Dato;Start;Destinasjon;Formål;Base Km;Retur?;Omkjøring Info;Total Km;Km-Sats;Total Km-godtgj;Utlegg;Totalsum";
    const csvRows = trips.map(t => {
       const expenseTotal = t.expenses.reduce((sum, e) => sum + e.amount, 0);
       const totalKm = calculateTotalKm(t);
       const mileageCost = totalKm * settings.perKmRate;
       const grandTotal = mileageCost + expenseTotal;
       
       let detourString = "";
       if (t.detour && t.detour.active) {
          detourString = `${t.detour.address}: ${t.detour.reason} (${t.detour.distanceKm}km)`;
       }

       return `${t.date};"${t.startAddress}";"${t.destinationAddress}";"${t.purpose}";${t.distanceKm.toString().replace('.', ',')};${t.isRoundTrip ? 'Ja' : 'Nei'};"${detourString}";${totalKm.toString().replace('.', ',')};${settings.perKmRate.toString().replace('.', ',')};${mileageCost.toFixed(2).replace('.', ',')};${expenseTotal};${grandTotal.toFixed(2).replace('.', ',')}`;
    });

    // Combine employee info at top, then headers, then data
    const csvContent = [metaRows, headers, ...csvRows].join("\n");
    
    // Add BOM for proper UTF-8 handling in Excel
    const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' });
    
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", `kjørebok_${settings.employeeName ? settings.employeeName.replace(/\s+/g, '_') : 'eksport'}_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleBackup = () => {
      const data = {
          settings,
          trips,
          version: '1.0',
          exportDate: new Date().toISOString()
      };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `kjørebok_backup_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
  };

  const handleImportClick = () => {
      importInputRef.current?.click();
  };

  const handleImportFile = (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;
      
      const reader = new FileReader();
      reader.onload = (e) => {
          try {
              const content = e.target?.result as string;
              const data = JSON.parse(content);
              
              if (data.trips && Array.isArray(data.trips)) {
                  if(confirm(`Vil du overskrive dagens data med ${data.trips.length} turer fra backup?`)) {
                      setTrips(data.trips);
                      if(data.settings) setSettings(data.settings);
                      alert("Data er gjenopprettet!");
                  }
              } else {
                  alert("Ugyldig backup-fil.");
              }
          } catch (err) {
              alert("Kunne ikke lese filen.");
          }
      };
      reader.readAsText(file);
      // Reset input
      if(importInputRef.current) importInputRef.current.value = '';
  };

  // Render Views
  const renderHome = () => (
    <>
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6 mb-6">
        <h2 className="text-xl font-bold text-slate-800 mb-2">Hei{settings.employeeName ? `, ${settings.employeeName.split(' ')[0]}` : ''}! 👋</h2>
        <p className="text-slate-500 mb-6">Hvor skal du kjøre i dag?</p>
        <VoiceRecorder onTranscript={handleVoiceTranscript} isProcessing={isProcessing} />
      </div>

      <div className="flex justify-between items-end mb-4 px-2">
        <h3 className="text-lg font-bold text-slate-800">Nylige turer</h3>
        <button onClick={addManualTrip} className="text-brand-600 text-sm font-semibold hover:underline">
          + Manuell registrering
        </button>
      </div>
      
      {/* Show only 5 recent trips on home */}
      <TripList 
        trips={trips.slice(0, 5)} 
        onDelete={deleteTrip} 
        onEdit={handleEditTrip} 
        settings={settings}
      />
      
      {trips.length > 5 && (
        <button onClick={() => setView('history')} className="w-full py-3 mt-4 text-center text-slate-500 font-medium hover:text-slate-700">
          Se alle turer i arkivet →
        </button>
      )}
    </>
  );

  const renderHistory = () => (
    <div className="space-y-4">
      <div className="flex justify-between items-center mb-2">
         <div>
            <h2 className="text-xl font-bold text-slate-800">Arkiv</h2>
            <p className="text-slate-500 text-sm">Totalt {trips.length} turer lagret</p>
         </div>
         <button 
           onClick={exportExcel}
           className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-lg flex items-center space-x-2 text-sm font-semibold shadow-sm"
         >
           <Download className="w-4 h-4" />
           <span>Excel</span>
         </button>
      </div>
      <TripList 
        trips={trips} 
        onDelete={deleteTrip} 
        onEdit={handleEditTrip} 
        settings={settings}
      />
    </div>
  );
  
  const renderExpenses = () => {
    const allExpenses = trips
        .flatMap(t => t.expenses.map(e => ({ ...e, tripDate: t.date, tripDest: t.destinationAddress, tripId: t.id })))
        .sort((a, b) => new Date(b.tripDate).getTime() - new Date(a.tripDate).getTime());

    return (
      <div className="space-y-6">
          <div className="bg-brand-50 border border-brand-100 p-4 rounded-xl text-brand-900 text-sm">
             <div className="font-semibold mb-1">Informasjon</div>
             Utlegg administreres nå direkte inne på hver enkelt tur. Gå til en tur og trykk "Rediger" for å legge til nye utlegg.
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex justify-between items-center">
                  <span className="font-semibold text-slate-700">Utleggsoversikt</span>
                  <span className="text-sm text-slate-400">{allExpenses.length} utlegg totalt</span>
              </div>
              
              {allExpenses.length === 0 ? (
                  <div className="p-12 text-center text-slate-500 flex flex-col items-center">
                      <div className="bg-slate-50 p-3 rounded-full mb-3">
                        <DollarSign className="w-6 h-6 text-slate-300" />
                      </div>
                      Ingen utlegg registrert enda.
                  </div>
              ) : (
                  <div>
                      {allExpenses.map((exp, idx) => (
                          <div key={`${exp.id}-${idx}`} className="flex justify-between items-center p-4 border-b border-slate-50 last:border-0 hover:bg-slate-50 transition-colors">
                              <div>
                                  <div className="font-medium text-slate-800">{exp.description}</div>
                                  <div className="text-xs text-slate-500">
                                      {new Date(exp.tripDate).toLocaleDateString('no-NO', {day: '2-digit', month: '2-digit'})} • 
                                      <span className="ml-1 text-slate-400">Tur til {exp.tripDest}</span>
                                  </div>
                              </div>
                              <div className="flex items-center gap-4">
                                  <span className="font-bold text-slate-900">{exp.amount} kr</span>
                                  <div className="w-6 h-6 flex items-center justify-center rounded-full bg-slate-100 text-slate-400">
                                     <span className="text-[10px] uppercase">{exp.category.substring(0,1)}</span>
                                  </div>
                              </div>
                          </div>
                      ))}
                  </div>
              )}
          </div>
      </div>
  )};

  const renderSettings = () => (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6 space-y-6">
      <h2 className="text-xl font-bold text-slate-800">Innstillinger</h2>
      
      {/* Employee Info Section */}
      <div className="bg-brand-50/50 p-4 rounded-xl border border-brand-100 space-y-4">
         <div className="flex items-center space-x-2 text-brand-600 mb-2">
            <User className="w-5 h-5" />
            <span className="font-bold text-sm uppercase tracking-wide">Min Profil</span>
         </div>
         <div className="grid grid-cols-2 gap-3">
             <div className="col-span-2">
                <label className="block text-xs font-bold text-slate-500 mb-1">Ditt Navn</label>
                <input
                  type="text"
                  placeholder="Ola Nordmann"
                  value={settings.employeeName}
                  onChange={(e) => setSettings({...settings, employeeName: e.target.value})}
                  className="w-full rounded-lg border-slate-200 p-2.5 bg-white border outline-none focus:border-brand-500"
                />
             </div>
             <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Ansattnr</label>
                <input
                  type="text"
                  placeholder="12345"
                  value={settings.employeeId}
                  onChange={(e) => setSettings({...settings, employeeId: e.target.value})}
                  className="w-full rounded-lg border-slate-200 p-2.5 bg-white border outline-none focus:border-brand-500"
                />
             </div>
         </div>
      </div>

      {/* Company Info Section */}
      <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-4">
         <div className="flex items-center space-x-2 text-slate-700 mb-2">
            <Building2 className="w-5 h-5" />
            <span className="font-bold text-sm uppercase tracking-wide">Firma (Arbeidsgiver)</span>
         </div>
         <div>
            <label className="block text-xs font-bold text-slate-500 mb-1">Firmanavn</label>
            <input
              type="text"
              placeholder="Bedrift AS"
              value={settings.companyName}
              onChange={(e) => setSettings({...settings, companyName: e.target.value})}
              className="w-full rounded-lg border-slate-200 p-2.5 bg-white border outline-none focus:border-slate-400"
            />
         </div>
         <div>
            <label className="block text-xs font-bold text-slate-500 mb-1">Organisasjonsnummer</label>
            <input
              type="text"
              placeholder="987 654 321"
              value={settings.companyOrgNumber}
              onChange={(e) => setSettings({...settings, companyOrgNumber: e.target.value})}
              className="w-full rounded-lg border-slate-200 p-2.5 bg-white border outline-none focus:border-slate-400"
            />
         </div>
         <div className="pt-2 border-t border-slate-200 mt-2">
             <div className="flex items-center space-x-2 text-slate-700 mb-2">
                <Car className="w-4 h-4" />
                <span className="font-bold text-xs uppercase tracking-wide">Bilinformasjon</span>
             </div>
             <label className="block text-xs font-bold text-slate-500 mb-1">Reg.nr</label>
             <input
                  type="text"
                  placeholder="AB 12345"
                  value={settings.carRegistrationNumber}
                  onChange={(e) => setSettings({...settings, carRegistrationNumber: e.target.value})}
                  className="w-full rounded-lg border-slate-200 p-2.5 bg-white border outline-none focus:border-slate-400 uppercase"
                />
         </div>
      </div>

      <div className="border-t border-slate-100 my-4"></div>

      {/* Route & Address Settings */}
      <div className="space-y-4">
        <h3 className="text-sm font-bold text-slate-800 flex items-center">
            <MapPin className="w-4 h-4 mr-2" />
            Adresser og Ruter
        </h3>
        
        <div>
            <label className="block text-xs font-bold text-slate-500 mb-1">Standard startadresse (Jobb)</label>
            <input
            type="text"
            value={settings.defaultStartAddress}
            onChange={(e) => setSettings({...settings, defaultStartAddress: e.target.value})}
            className="w-full rounded-lg border-slate-200 p-2.5 bg-slate-50 border outline-none focus:border-brand-500"
            />
        </div>

        <div>
            <label className="block text-xs font-bold text-slate-500 mb-1">Standard hjemmeadresse</label>
            <input
            type="text"
            placeholder="Gatenavn 1, Poststed"
            value={settings.defaultHomeAddress || ''}
            onChange={(e) => setSettings({...settings, defaultHomeAddress: e.target.value})}
            className="w-full rounded-lg border-slate-200 p-2.5 bg-slate-50 border outline-none focus:border-brand-500"
            />
            <p className="text-[10px] text-slate-400 mt-1">Brukes for automatisk utregning når du sier "kjørte hjemmefra".</p>
        </div>
      </div>

      <div className="border-t border-slate-100 my-4"></div>

      {/* Reporting Settings */}
      <div className="space-y-4">
        <h3 className="text-sm font-bold text-slate-800 flex items-center">
            <Send className="w-4 h-4 mr-2" />
            Rapportering
        </h3>

        <div>
            <label className="block text-xs font-bold text-slate-500 mb-1">E-post til regnskap</label>
            <input
            type="email"
            value={settings.accountantEmail}
            onChange={(e) => setSettings({...settings, accountantEmail: e.target.value})}
            className="w-full rounded-lg border-slate-200 p-2.5 bg-slate-50 border outline-none focus:border-brand-500"
            />
        </div>

        <div className="grid grid-cols-2 gap-4">
            <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Km-sats (kr)</label>
                <input
                type="number"
                step="0.1"
                value={settings.perKmRate}
                onChange={(e) => setSettings({...settings, perKmRate: parseFloat(e.target.value)})}
                className="w-full rounded-lg border-slate-200 p-2.5 bg-slate-50 border outline-none focus:border-brand-500"
                />
            </div>

            <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Intervall (mnd)</label>
                <select
                value={settings.reportIntervalMonths}
                onChange={(e) => setSettings({...settings, reportIntervalMonths: Number(e.target.value)})}
                className="w-full rounded-lg border-slate-200 p-2.5 bg-slate-50 border outline-none focus:border-brand-500"
                >
                <option value={1}>Hver måned</option>
                <option value={2}>Hver 2. måned</option>
                <option value={3}>Hver 3. måned</option>
                <option value={12}>Årlig</option>
                </select>
            </div>
        </div>
      </div>
      
      {/* Backup Section */}
      <div className="pt-4 border-t border-slate-100">
          <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center">
              <Database className="w-4 h-4 mr-2" />
              Sikkerhetskopi & Data
          </h3>
          <div className="grid grid-cols-2 gap-3">
              <button 
                onClick={handleBackup}
                className="flex flex-col items-center justify-center p-3 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors text-slate-600"
              >
                  <Download className="w-5 h-5 mb-1" />
                  <span className="text-xs font-medium">Last ned backup</span>
              </button>
              <button 
                onClick={handleImportClick}
                className="flex flex-col items-center justify-center p-3 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors text-slate-600"
              >
                  <Upload className="w-5 h-5 mb-1" />
                  <span className="text-xs font-medium">Gjenopprett</span>
              </button>
              <input 
                  type="file" 
                  ref={importInputRef} 
                  className="hidden" 
                  accept=".json" 
                  onChange={handleImportFile}
              />
          </div>
          <p className="text-[10px] text-slate-400 mt-2">
              Siden appen kjører lokalt i nettleseren din, anbefales det å laste ned en backup jevnlig for å sikre at data ikke går tapt ved sletting av logg.
          </p>
      </div>

      <div className="pt-8 pb-4 border-t border-slate-100 mt-4 text-center">
           <div className="flex items-center justify-center space-x-2 opacity-50 mb-1">
               <div className="h-4 w-4 bg-slate-400 rounded flex items-center justify-center text-white text-[8px] font-bold">Ki</div>
           </div>
           <p className="text-xs text-slate-400 font-medium">Utviklet av Ki-Resepsjonen</p>
           <p className="text-[10px] text-slate-300">v1.1</p>
      </div>
    </div>
  );

  return (
    <div className="max-w-md mx-auto h-[100dvh] bg-slate-50 flex flex-col font-sans overflow-hidden">
      {/* Header */}
      <header className="bg-white border-b border-slate-100 px-6 py-4 sticky top-0 z-20 shadow-sm flex-none">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-3">
             <div className="h-10 px-3 bg-brand-500 rounded-lg flex items-center justify-center text-white font-bold text-lg shadow-sm">
                KiRes
             </div>
             <h1 className="text-xl font-extrabold text-slate-800 tracking-tight">KJØREBOK</h1>
          </div>
          <button onClick={sendReport} className="flex flex-col items-center justify-center bg-brand-50 hover:bg-brand-100 text-brand-600 p-2 rounded-lg transition-colors">
             <Send className="w-5 h-5 mb-0.5" />
             <span className="text-[10px] font-bold uppercase">Send</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 p-4 pb-28 overflow-y-auto scroll-smooth overscroll-contain">
        {view === 'home' && renderHome()}
        {view === 'history' && renderHistory()}
        {view === 'expenses' && renderExpenses()}
        {view === 'settings' && renderSettings()}
      </main>

      {/* Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 px-6 py-3 pb-6 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] z-30 max-w-md mx-auto">
        <div className="flex justify-between items-center text-xs font-medium">
          <button 
            onClick={() => setView('home')}
            className={`flex flex-col items-center space-y-1 w-16 ${view === 'home' ? 'text-brand-500' : 'text-slate-400 hover:text-slate-600'}`}
          >
            <Home className="w-6 h-6" strokeWidth={view === 'home' ? 2.5 : 2} />
            <span>Turer</span>
          </button>
          
           <button 
            onClick={() => setView('history')}
            className={`flex flex-col items-center space-y-1 w-16 ${view === 'history' ? 'text-brand-500' : 'text-slate-400 hover:text-slate-600'}`}
          >
            <Archive className="w-6 h-6" strokeWidth={view === 'history' ? 2.5 : 2} />
            <span>Arkiv</span>
          </button>

          <button 
            onClick={() => setView('expenses')}
            className={`flex flex-col items-center space-y-1 w-16 ${view === 'expenses' ? 'text-brand-500' : 'text-slate-400 hover:text-slate-600'}`}
          >
            <DollarSign className="w-6 h-6" strokeWidth={view === 'expenses' ? 2.5 : 2} />
            <span>Utlegg</span>
          </button>

          <button 
            onClick={() => setView('settings')}
            className={`flex flex-col items-center space-y-1 w-16 ${view === 'settings' ? 'text-brand-500' : 'text-slate-400 hover:text-slate-600'}`}
          >
            <SettingsIcon className="w-6 h-6" strokeWidth={view === 'settings' ? 2.5 : 2} />
            <span>Oppsett</span>
          </button>
        </div>
      </nav>

      {/* Modals */}
      <EditTripModal 
        isOpen={showEditModal} 
        onClose={() => setShowEditModal(false)}
        onSave={saveTrip}
        trip={editingTrip || {}}
        settings={settings}
      />
    </div>
  );
};

export default App;