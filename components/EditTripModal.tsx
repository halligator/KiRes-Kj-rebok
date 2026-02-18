import React, { useState, useEffect, useRef } from 'react';
import { Trip, Settings, Expense, Detour } from '../types';
import { X, Save, Navigation, ExternalLink, Plus, Trash2, Camera, Loader2, Image as ImageIcon, CornerUpRight, Home, Briefcase, RefreshCw, AlertCircle } from 'lucide-react';
import { parseReceiptFromImage, recalculateRoute } from '../services/geminiService';

interface EditTripModalProps {
  trip: Partial<Trip>;
  settings: Settings;
  isOpen: boolean;
  onClose: () => void;
  onSave: (trip: Trip) => void;
}

const EditTripModal: React.FC<EditTripModalProps> = ({ trip, settings, isOpen, onClose, onSave }) => {
  const [formData, setFormData] = useState<Partial<Trip>>({ ...trip, expenses: trip.expenses || [] });
  
  // Detour local state (helper to manage the object structure)
  const [detourData, setDetourData] = useState<Detour>({
    active: false,
    address: '',
    reason: '',
    distanceKm: 0,
    isRoundTrip: false
  });

  // Local state for new expense input
  const [newExpense, setNewExpense] = useState<Partial<Expense>>({
    category: 'bom',
    amount: 0,
    description: '',
    receiptImage: undefined
  });
  
  const [isAnalyzingReceipt, setIsAnalyzingReceipt] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setFormData({ ...trip, expenses: trip.expenses || [] });
    
    // Initialize detour state from trip prop
    if (trip.detour) {
      setDetourData(trip.detour);
    } else {
      // Reset if no detour
      setDetourData({
        active: false,
        address: '',
        reason: '',
        distanceKm: 0,
        isRoundTrip: false
      });
    }
  }, [trip]);

  if (!isOpen) return null;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'number' ? parseFloat(value) : value
    }));
  };

  const handleDetourChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;
    setDetourData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : (type === 'number' ? parseFloat(value) : value)
    }));
  };
  
  const toggleDetour = () => {
      setDetourData(prev => ({...prev, active: !prev.active}));
  };

  const setStartAddress = (type: 'work' | 'home') => {
    const addr = type === 'work' ? settings.defaultStartAddress : settings.defaultHomeAddress;
    setFormData(prev => ({ ...prev, startAddress: addr }));
    // Consider triggering calculation here too if dest is present
  };

  // Helper to add minutes to HH:MM time
  const addMinutesToTime = (timeStr: string, minutesToAdd: number): string => {
    if (!timeStr) return '';
    const [h, m] = timeStr.split(':').map(Number);
    const date = new Date();
    date.setHours(h, m + minutesToAdd);
    return date.toTimeString().slice(0, 5);
  };
  
  // Logic to update times based on trip type
  const handleRoundTripToggle = (e: React.ChangeEvent<HTMLInputElement>) => {
      const isRoundTrip = e.target.checked;
      setFormData(prev => {
          const updates = { ...prev, isRoundTrip };
          
          if (!prev.startTime || !prev.durationMinutes) return updates;
          
          if (isRoundTrip) {
              // Round Trip: Start + (Duration * 2) + 60 mins buffer (stay)
              updates.returnTime = addMinutesToTime(prev.startTime, (prev.durationMinutes * 2) + 60);
          } else {
              // One Way: Return time is effectively cleared, or set to arrival time if preferred. 
              // Usually for one-way, we display Start - Arrival. 
              // Let's clear returnTime so List component falls back to ArrivalTime or shows Start-Arrival correctly.
              updates.returnTime = ''; 
          }
          return updates;
      });
  };

  const handleRecalculateRoute = async () => {
    if (!formData.startAddress || !formData.destinationAddress) return;
    
    setIsRecalculating(true);
    try {
        const result = await recalculateRoute(formData.startAddress, formData.destinationAddress);
        
        setFormData(prev => {
            const updates: Partial<Trip> = { ...prev };
            
            // Update distance and duration
            updates.distanceKm = result.distanceKm;
            updates.durationMinutes = result.durationMinutes;

            // Recalculate arrival time based on duration (Always Start + Duration)
            if (prev.startTime) {
                const arrival = addMinutesToTime(prev.startTime, result.durationMinutes);
                updates.arrivalTime = arrival;
                
                // Recalculate return time based on RoundTrip status
                if (prev.isRoundTrip) {
                     // Start + (Duration * 2) + 60 min stay
                     updates.returnTime = addMinutesToTime(prev.startTime, (result.durationMinutes * 2) + 60);
                } else {
                     updates.returnTime = '';
                }
            }

            return updates;
        });
    } catch (e) {
        console.error("Failed to recalculate", e);
    } finally {
        setIsRecalculating(false);
    }
  };

  const handleAddExpense = () => {
    if (!newExpense.amount || !newExpense.description) return;
    
    const expense: Expense = {
      id: crypto.randomUUID(),
      category: newExpense.category as any,
      amount: Number(newExpense.amount),
      description: newExpense.description,
      receiptImage: newExpense.receiptImage
    };

    setFormData(prev => ({
      ...prev,
      expenses: [...(prev.expenses || []), expense]
    }));

    setNewExpense({ category: 'bom', amount: 0, description: '', receiptImage: undefined });
  };

  const removeExpense = (id: string) => {
    setFormData(prev => ({
      ...prev,
      expenses: (prev.expenses || []).filter(e => e.id !== id)
    }));
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsAnalyzingReceipt(true);

    try {
      // Convert to base64
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64String = (reader.result as string).split(',')[1];
        const fullBase64 = reader.result as string;
        
        try {
          // Send to Gemini
          const analysis = await parseReceiptFromImage(base64String);
          
          setNewExpense(prev => ({
            ...prev,
            amount: analysis.amount || 0,
            description: analysis.description || "Uidentifisert kvittering",
            category: analysis.category || 'annet',
            receiptImage: fullBase64
          }));
        } catch (error) {
          alert("Kunne ikke analysere kvitteringen. Prøv igjen eller fyll ut manuelt.");
        } finally {
          setIsAnalyzingReceipt(false);
        }
      };
      reader.readAsDataURL(file);
    } catch (error) {
      console.error("Error reading file", error);
      setIsAnalyzingReceipt(false);
    }
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  const handleSave = () => {
    if (!formData.date || !formData.destinationAddress || !formData.distanceKm) {
      alert("Vennligst fyll ut dato, destinasjon og distanse.");
      return;
    }

    const fullTrip: Trip = {
      id: formData.id || crypto.randomUUID(),
      date: formData.date,
      startAddress: formData.startAddress || settings.defaultStartAddress,
      destinationAddress: formData.destinationAddress,
      distanceKm: formData.distanceKm,
      durationMinutes: formData.durationMinutes,
      detour: detourData.active ? detourData : undefined,
      startTime: formData.startTime || '08:00',
      arrivalTime: formData.arrivalTime || '09:00',
      returnTime: formData.returnTime || '',
      purpose: formData.purpose || settings.defaultPurpose,
      isRoundTrip: formData.isRoundTrip !== undefined ? formData.isRoundTrip : true,
      expenses: formData.expenses || [],
      timestamp: Date.now(),
      ...formData
    } as Trip;

    onSave(fullTrip);
  };

  const openGoogleMaps = () => {
    const origin = encodeURIComponent(formData.startAddress || settings.defaultStartAddress);
    const dest = encodeURIComponent(formData.destinationAddress || '');
    let url = `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${dest}&travelmode=driving`;
    
    // Add waypoint if detour
    if (detourData.active && detourData.address) {
        const waypoint = encodeURIComponent(detourData.address);
        url += `&waypoints=${waypoint}`;
    }
    
    window.open(url, '_blank');
  };
  
  // Calculate display total
  const baseDist = formData.distanceKm || 0;
  const baseRound = formData.isRoundTrip !== false;
  
  const detourDist = detourData.active ? (detourData.distanceKm || 0) : 0;
  const detourRound = detourData.active ? detourData.isRoundTrip : false;

  const totalKm = (baseDist * (baseRound ? 2 : 1)) + (detourDist * (detourRound ? 2 : 1));

  const isStartingFromHome = formData.startAddress === settings.defaultHomeAddress;

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto flex flex-col">
        <div className="sticky top-0 bg-white border-b border-slate-100 p-4 flex justify-between items-center z-10 rounded-t-2xl">
          <h2 className="text-xl font-bold text-slate-800">
            {formData.id ? 'Rediger Kjøretur' : 'Bekreft Kjøretur'}
          </h2>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
            <X className="w-6 h-6 text-slate-500" />
          </button>
        </div>

        <div className="p-6 space-y-6 overflow-y-auto">
          {/* Map Preview Link */}
          <div className="bg-brand-50 p-4 rounded-lg flex items-center justify-between border border-brand-100 gap-3">
             <div className="flex items-center space-x-3 flex-1 min-w-0">
               <div className="bg-brand-100 p-2 rounded-full flex-shrink-0">
                 <Navigation className="w-5 h-5 text-brand-600" />
               </div>
               <div className="overflow-hidden">
                 <p className="text-xs text-brand-600 font-semibold uppercase tracking-wider">Rute</p>
                 <p className="text-sm text-slate-700 truncate">
                    {formData.startAddress} <span className="text-slate-400">➔</span> {formData.destinationAddress}
                    {detourData.active && <span className="text-slate-500 text-xs block truncate">via {detourData.address}</span>}
                 </p>
               </div>
             </div>
             <button onClick={openGoogleMaps} className="text-brand-600 hover:text-brand-800 p-1 flex-shrink-0">
               <ExternalLink className="w-5 h-5" />
             </button>
          </div>

          {/* Start Address Toggle */}
          <div className="flex space-x-2 bg-slate-100 p-1 rounded-lg">
             <button 
                onClick={() => setStartAddress('work')}
                className={`flex-1 flex items-center justify-center space-x-2 py-2 rounded-md text-sm font-medium transition-all ${!isStartingFromHome ? 'bg-white shadow text-brand-600' : 'text-slate-500 hover:text-slate-700'}`}
             >
                <Briefcase className="w-4 h-4" />
                <span>Jobb (Standard)</span>
             </button>
             <button 
                onClick={() => setStartAddress('home')}
                className={`flex-1 flex items-center justify-center space-x-2 py-2 rounded-md text-sm font-medium transition-all ${isStartingFromHome ? 'bg-white shadow text-brand-600' : 'text-slate-500 hover:text-slate-700'}`}
             >
                <Home className="w-4 h-4" />
                <span>Hjemme</span>
             </button>
          </div>

          {/* Form Fields */}
          <div className="grid grid-cols-2 gap-4">
            
            {/* Start Address Input */}
            <div className="col-span-2">
               <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">Startadresse</label>
               <input 
                  type="text"
                  name="startAddress"
                  value={formData.startAddress || ''}
                  onChange={handleChange}
                  className="w-full rounded-lg border-slate-200 p-3 bg-slate-50 border text-sm text-slate-600"
               />
            </div>

            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">Destinasjon (Bedrift/Adresse)</label>
              <div className="relative flex items-center">
                  <input
                    type="text"
                    name="destinationAddress"
                    value={formData.destinationAddress || ''}
                    onChange={handleChange}
                    onBlur={() => { if(formData.destinationAddress && formData.destinationAddress.length > 3) handleRecalculateRoute() }}
                    placeholder="Bedrift AS, Gatenavn 1"
                    className="w-full rounded-lg border-slate-200 focus:border-brand-500 focus:ring-brand-500 p-3 bg-slate-50 border font-medium text-slate-900 pr-10"
                  />
                  <button 
                    onClick={handleRecalculateRoute}
                    disabled={isRecalculating}
                    title="Oppdater rute og tid"
                    className="absolute right-2 p-1.5 text-slate-400 hover:text-brand-600 rounded-full hover:bg-brand-50 transition-colors"
                  >
                    <RefreshCw className={`w-5 h-5 ${isRecalculating ? 'animate-spin text-brand-600' : ''}`} />
                  </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">Dato</label>
              <input
                type="date"
                name="date"
                value={formData.date || ''}
                onChange={handleChange}
                className="w-full rounded-lg border-slate-200 focus:border-brand-500 focus:ring-brand-500 p-3 bg-slate-50 border font-medium text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">Distanse én vei (km)</label>
              <input
                type="number"
                name="distanceKm"
                value={formData.distanceKm || 0}
                onChange={handleChange}
                step="0.1"
                className="w-full rounded-lg border-slate-200 focus:border-brand-500 focus:ring-brand-500 p-3 bg-slate-50 border font-medium text-slate-900"
              />
            </div>

            {/* Detour Section */}
            <div className="col-span-2 border border-slate-200 rounded-lg p-3 bg-slate-50/50">
                <div className="flex items-center justify-between mb-2">
                     <label className="flex items-center space-x-2 text-sm font-bold text-slate-700 cursor-pointer">
                        <input 
                            type="checkbox" 
                            checked={detourData.active}
                            onChange={toggleDetour}
                            className="w-4 h-4 text-brand-600 rounded focus:ring-brand-500 border-gray-300"
                        />
                        <span className="flex items-center"><CornerUpRight className="w-4 h-4 mr-1 text-slate-500"/> Legg til omkjøring</span>
                     </label>
                </div>
                
                {detourData.active && (
                    <div className="space-y-3 mt-3 pl-6 border-l-2 border-slate-200">
                        <div>
                            <input
                                type="text"
                                name="address"
                                value={detourData.address}
                                onChange={handleDetourChange}
                                placeholder="Adresse for omkjøring"
                                className="w-full rounded border-slate-200 p-2 text-sm"
                            />
                        </div>
                        <div>
                            <input
                                type="text"
                                name="reason"
                                value={detourData.reason}
                                onChange={handleDetourChange}
                                placeholder="Begrunnelse (f.eks 'hente vare')"
                                className="w-full rounded border-slate-200 p-2 text-sm"
                            />
                        </div>
                        <div className="flex gap-4">
                            <div className="flex-1">
                                <label className="text-xs text-slate-500 block mb-1">Ekstra Km</label>
                                <input
                                    type="number"
                                    name="distanceKm"
                                    value={detourData.distanceKm}
                                    onChange={handleDetourChange}
                                    className="w-full rounded border-slate-200 p-2 text-sm"
                                />
                            </div>
                            <div className="flex items-center pt-5">
                                <label className="flex items-center space-x-2 text-xs text-slate-600 cursor-pointer">
                                    <input 
                                        type="checkbox" 
                                        name="isRoundTrip"
                                        checked={detourData.isRoundTrip}
                                        onChange={handleDetourChange}
                                        className="w-4 h-4 text-brand-600 rounded border-gray-300"
                                    />
                                    <span>Tur/Retur (x2)</span>
                                </label>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">Avreise</label>
              <input
                type="time"
                name="startTime"
                value={formData.startTime || ''}
                onChange={handleChange}
                className="w-full rounded-lg border-slate-200 focus:border-brand-500 focus:ring-brand-500 p-3 bg-slate-50 border font-medium text-slate-900"
              />
            </div>

             <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">Retur (std: +3t)</label>
              <input
                type="time"
                name="returnTime"
                value={formData.returnTime || ''}
                onChange={handleChange}
                placeholder={formData.isRoundTrip ? "Sluttid" : "Ikke valgt"}
                className="w-full rounded-lg border-slate-200 focus:border-brand-500 focus:ring-brand-500 p-3 bg-slate-50 border font-medium text-slate-900"
              />
            </div>
            
            <div className="col-span-2 py-2 flex items-center justify-between bg-slate-50 p-3 rounded-lg border border-slate-100">
                <label className="flex items-center space-x-3 cursor-pointer">
                    <input 
                        type="checkbox"
                        name="isRoundTrip"
                        checked={formData.isRoundTrip !== false} // Default true
                        onChange={handleRoundTripToggle}
                        className="w-5 h-5 text-brand-600 rounded focus:ring-brand-500 border-gray-300"
                    />
                    <span className="text-slate-700 font-medium">Tur/Retur (Hovedrute)</span>
                </label>
                <div className="text-right">
                    <span className="text-xs text-slate-500 uppercase font-bold block">Totalt</span>
                    <span className="text-lg font-bold text-brand-600">{totalKm.toFixed(1)} km</span>
                </div>
            </div>

            <div className="col-span-2">
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-1">Formål</label>
              <select
                name="purpose"
                value={formData.purpose || settings.defaultPurpose}
                onChange={handleChange}
                className="w-full rounded-lg border-slate-200 focus:border-brand-500 focus:ring-brand-500 p-3 bg-slate-50 border font-medium text-slate-900"
              >
                <option value="Bedriftsbesøk">Bedriftsbesøk</option>
                <option value="Kundemøte">Kundemøte</option>
                <option value="Kurs/Konferanse">Kurs/Konferanse</option>
                <option value="Levering">Levering</option>
                <option value="Annet">Annet</option>
              </select>
            </div>
          </div>

          {/* Expenses Section */}
          <div className="border-t border-slate-100 pt-6">
            <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wide mb-4">Utlegg knyttet til turen</h3>
            
            {/* Expense List */}
            <div className="space-y-2 mb-4">
              {(formData.expenses || []).map(expense => (
                <div key={expense.id} className="flex justify-between items-center bg-slate-50 p-3 rounded-lg border border-slate-100">
                  <div className="flex items-center space-x-3 flex-1 overflow-hidden">
                    {expense.receiptImage ? (
                      <div className="w-10 h-10 rounded bg-slate-200 flex-shrink-0 bg-cover bg-center border border-slate-300" style={{backgroundImage: `url(${expense.receiptImage})`}}></div>
                    ) : (
                      <div className="w-10 h-10 rounded bg-red-50 border border-red-200 flex items-center justify-center flex-shrink-0 text-red-500" title="Mangler kvittering">
                         <AlertCircle className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-800 truncate">{expense.description}</div>
                      <div className="flex items-center space-x-2">
                        <div className="text-xs text-slate-500 capitalize">{expense.category}</div>
                        {!expense.receiptImage && (
                            <span className="text-[10px] font-bold text-red-500 bg-red-50 px-1.5 py-0.5 rounded">MANGLER BILAG</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center space-x-3 pl-2">
                    <span className="font-bold text-slate-900 whitespace-nowrap">{expense.amount} kr</span>
                    <button onClick={() => removeExpense(expense.id)} className="text-slate-400 hover:text-red-500">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
              {(!formData.expenses || formData.expenses.length === 0) && (
                <div className="text-center p-4 text-slate-400 text-sm italic border border-dashed border-slate-200 rounded-lg">
                  Ingen utlegg registrert
                </div>
              )}
            </div>

            {/* Add Expense Form */}
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 relative">
              {isAnalyzingReceipt && (
                <div className="absolute inset-0 bg-white/80 backdrop-blur-[1px] z-10 flex flex-col items-center justify-center rounded-lg">
                  <Loader2 className="w-8 h-8 text-brand-600 animate-spin mb-2" />
                  <span className="text-xs font-semibold text-brand-600">Analyserer kvittering...</span>
                </div>
              )}
              
              <div className="flex justify-between items-center mb-3">
                 <span className="text-xs font-bold text-slate-500 uppercase">Nytt utlegg</span>
                 <button 
                   onClick={triggerFileInput} 
                   className="text-xs flex items-center space-x-1 text-brand-600 font-semibold hover:text-brand-800 bg-brand-50 px-2 py-1 rounded"
                 >
                   <Camera className="w-3.5 h-3.5" />
                   <span>Skann Bilag</span>
                 </button>
                 <input 
                   type="file" 
                   ref={fileInputRef} 
                   className="hidden" 
                   accept="image/*" 
                   onChange={handleFileChange}
                 />
              </div>
              
              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-12 md:col-span-4">
                  <input 
                    type="text" 
                    placeholder="Beskrivelse"
                    className="w-full p-2 rounded border border-slate-200 text-sm"
                    value={newExpense.description}
                    onChange={e => setNewExpense({...newExpense, description: e.target.value})}
                  />
                </div>
                <div className="col-span-6 md:col-span-3">
                  <select
                    className="w-full p-2 rounded border border-slate-200 text-sm"
                    value={newExpense.category}
                    onChange={e => setNewExpense({...newExpense, category: e.target.value as any})}
                  >
                    <option value="bom">Bom</option>
                    <option value="parkering">Parkering</option>
                    <option value="ferge">Ferge</option>
                    <option value="annet">Annet</option>
                  </select>
                </div>
                <div className="col-span-6 md:col-span-3">
                  <input 
                    type="number" 
                    placeholder="Kr"
                    className="w-full p-2 rounded border border-slate-200 text-sm"
                    value={newExpense.amount || ''}
                    onChange={e => setNewExpense({...newExpense, amount: parseFloat(e.target.value)})}
                  />
                </div>
                <div className="col-span-12 md:col-span-2">
                  <button 
                    onClick={handleAddExpense}
                    className="w-full h-full min-h-[36px] bg-brand-600 hover:bg-brand-700 text-white rounded flex items-center justify-center"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {newExpense.receiptImage && (
                <div className="mt-2 text-xs text-green-600 flex items-center">
                   <ImageIcon className="w-3 h-3 mr-1" />
                   Bilag lagt til midlertidig (lagre for å bekrefte)
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-slate-100 flex space-x-3 bg-slate-50 rounded-b-2xl">
          <button 
            onClick={onClose}
            className="flex-1 py-3 px-4 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-100 transition-colors"
          >
            Avbryt
          </button>
          <button 
            onClick={handleSave}
            className="flex-1 py-3 px-4 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 transition-colors shadow-md flex items-center justify-center space-x-2"
          >
            <Save className="w-5 h-5" />
            <span>Lagre Tur</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default EditTripModal;