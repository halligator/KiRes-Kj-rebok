import React, { useState } from 'react';
import { Trip, Settings } from '../types';
import { MapPin, Calendar, Clock, Briefcase, Car, Trash2, Edit2, DollarSign } from 'lucide-react';

interface TripListProps {
  trips: Trip[];
  settings: Settings;
  onDelete: (id: string) => void;
  onEdit: (trip: Trip) => void;
}

const TripList: React.FC<TripListProps> = ({ trips, settings, onDelete, onEdit }) => {
  if (trips.length === 0) {
    return (
      <div className="text-center py-12">
        <div className="bg-slate-100 p-4 rounded-full inline-block mb-4">
          <Car className="w-8 h-8 text-slate-400" />
        </div>
        <h3 className="text-lg font-medium text-slate-900">Ingen turer registrert</h3>
        <p className="text-slate-500">Bruk mikrofonen for å legge til din første tur.</p>
      </div>
    );
  }

  // Sort by date descending
  const sortedTrips = [...trips].sort((a, b) => b.timestamp - a.timestamp);

  return (
    <div className="space-y-4 pb-24">
      {sortedTrips.map((trip) => {
        const expenseSum = (trip.expenses || []).reduce((acc, curr) => acc + curr.amount, 0);
        
        // Calculate total km including detour and round trip logic
        const baseKm = trip.distanceKm * (trip.isRoundTrip ? 2 : 1);
        const detourKm = trip.detour?.active 
            ? trip.detour.distanceKm * (trip.detour.isRoundTrip ? 2 : 1)
            : 0;
        const totalKm = baseKm + detourKm;
        
        // Calculate mileage cost
        const mileageCost = totalKm * settings.perKmRate;
        const totalTripCost = mileageCost + expenseSum;
        
        return (
          <div key={trip.id} onClick={() => onEdit(trip)} className="bg-white rounded-xl p-5 shadow-sm border border-slate-100 transition-all hover:shadow-md cursor-pointer group">
            <div className="flex justify-between items-start mb-3">
              <div className="flex items-center space-x-2 text-slate-500 text-sm">
                <Calendar className="w-4 h-4" />
                <span className="font-medium text-slate-700">
                  {new Date(trip.date).toLocaleDateString('no-NO', { weekday: 'long', day: 'numeric', month: 'long' })}
                </span>
              </div>
              <div className="flex space-x-1">
                 <button 
                  onClick={(e) => { e.stopPropagation(); onDelete(trip.id); }}
                  className="flex items-center space-x-1 text-slate-300 hover:text-red-600 transition-colors p-1.5 rounded hover:bg-red-50"
                  title="Slett tur"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-start space-x-3 mb-4">
              <div className="flex flex-col items-center mt-1">
                <div className="w-2 h-2 rounded-full bg-slate-300"></div>
                <div className="w-0.5 h-8 bg-slate-100 my-1"></div>
                <div className="w-2 h-2 rounded-full bg-brand-500"></div>
              </div>
              <div className="flex-1">
                <p className="text-sm text-slate-500 line-clamp-1">{trip.startAddress}</p>
                <div className="h-6"></div> {/* Spacer for the line */}
                <p className="font-semibold text-slate-900 text-lg line-clamp-1">{trip.destinationAddress}</p>
                {trip.detour?.active && (
                    <p className="text-xs text-slate-400 mt-1">Via {trip.detour.address}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 bg-slate-50 rounded-lg p-3 relative">
              <div className="flex items-center space-x-2">
                <Car className="w-4 h-4 text-brand-500" />
                <span className="text-sm font-semibold text-slate-700">{totalKm.toFixed(1)} km</span>
              </div>
              <div className="flex items-center space-x-2">
                <Clock className="w-4 h-4 text-orange-500" />
                <span className="text-sm text-slate-700">
                  {trip.startTime || '--:--'} - {trip.returnTime || trip.arrivalTime || '--:--'}
                </span>
              </div>
              <div className="flex items-center space-x-2 col-span-2">
                <Briefcase className="w-4 h-4 text-emerald-500" />
                <span className="text-sm text-slate-700 truncate">{trip.purpose}</span>
              </div>
            </div>

            <div className="mt-3 pt-3 border-t border-slate-100 flex justify-between items-center">
                <div className="text-xs text-slate-400">
                    <div>Kjøring: {Math.round(mileageCost)} kr ({settings.perKmRate} kr/km)</div>
                    {expenseSum > 0 && <div>Utlegg: {expenseSum} kr</div>}
                </div>
                <div className="text-right">
                    <span className="text-xs text-slate-500 font-medium block uppercase tracking-wider">Totalt</span>
                    <span className="text-xl font-bold text-brand-500">{Math.round(totalTripCost)} kr</span>
                </div>
            </div>
            
            <div className="mt-2 text-center h-0 overflow-hidden group-hover:h-auto transition-all">
                <span className="text-xs text-brand-500 font-medium opacity-0 group-hover:opacity-100 transition-opacity">
                    Trykk for å redigere
                </span>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default TripList;