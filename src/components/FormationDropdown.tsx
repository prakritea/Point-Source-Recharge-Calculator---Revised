/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Search, ChevronDown, Check } from 'lucide-react';
import { GeologicalFormation, FORMATIONS } from '../types';

interface FormationDropdownProps {
  selectedId: string | null;
  onSelect: (formationId: string | null) => void;
  isCustomYield: boolean;
  onToggleCustom: (val: boolean) => void;
}

export default function FormationDropdown({
  selectedId,
  onSelect,
  isCustomYield,
  onToggleCustom,
}: FormationDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedFormation = useMemo(() => {
    return FORMATIONS.find((f) => f.id === selectedId) || null;
  }, [selectedId]);

  // Filter formations based on query
  const filteredFormations = useMemo(() => {
    if (!searchQuery.trim()) return FORMATIONS;
    return FORMATIONS.filter((f) =>
      f.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      f.category.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [searchQuery]);

  // Group filtered formations
  const grouped = useMemo(() => {
    const alluvial = filteredFormations.filter((f) => f.category === 'ALLUVIAL AREAS');
    const hardRock = filteredFormations.filter((f) => f.category === 'HARD ROCK AREAS');
    return { alluvial, hardRock };
  }, [filteredFormations]);

  // Close dropdown on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Focus search input when dropdown opens
  useEffect(() => {
    if (isOpen && searchInputRef.current) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
    }
  }, [isOpen]);

  const handleSelect = (id: string | null) => {
    onSelect(id);
    if (id !== null) {
      onToggleCustom(false); // Use the indicative reference value when a formation is selected
    }
    setIsOpen(false);
    setSearchQuery('');
  };

  return (
    <div className="relative w-full" ref={dropdownRef} id="formation-dropdown-container">
      <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2 font-sans">
        Geological Formation (indicative reference values — unverified)
      </label>

      {/* Dropdown Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between px-4 py-3 bg-white border border-slate-200 hover:border-sky-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-100 rounded-xl shadow-xs transition-all text-left focus:outline-none cursor-pointer"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label="Geological Formation selection dropdown"
      >
        <span className="block truncate font-sans text-sm font-medium text-slate-800">
          {isCustomYield
            ? 'Custom / site-specific Specific Yield mode'
            : selectedFormation
            ? selectedFormation.name
            : 'Select Geological Formation...'}
        </span>
        <div className="flex items-center gap-2 ml-2 text-slate-400">
          {!isCustomYield && selectedFormation && (
            <span className="text-xs bg-sky-50 text-sky-700 px-2 py-0.5 rounded font-mono font-medium">
              Ref. Sy: {selectedFormation.recommendedYield}%
            </span>
          )}
          <ChevronDown size={18} className={`transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {/* Dropdown Options List */}
      {isOpen && (
        <div className="absolute left-0 mt-2 w-full bg-white border border-slate-200 rounded-2xl shadow-xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
          {/* Search Box */}
          <div className="flex items-center gap-2 px-3 py-2.5 border-b border-slate-100 bg-slate-50">
            <Search size={16} className="text-slate-400 shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              className="w-full text-xs font-sans text-slate-800 bg-transparent border-none outline-none placeholder:text-slate-400 focus:ring-0"
              placeholder="Search formations (e.g. Basalt, Alluvium, Sandstone)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search geological formations"
            />
          </div>

          {/* Formations Container */}
          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
            {/* Custom Option */}
            <div className="p-1">
              <button
                type="button"
                onClick={() => {
                  onToggleCustom(true);
                  handleSelect(null);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium font-sans text-left transition-colors cursor-pointer ${
                  isCustomYield
                    ? 'bg-amber-50 text-amber-900'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span>Enter Custom Specific Yield Value</span>
                {isCustomYield && <Check size={14} className="text-amber-600" />}
              </button>
            </div>

            {/* Alluvial Category */}
            {grouped.alluvial.length > 0 && (
              <div className="p-1">
                <div className="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-widest bg-slate-50/50 rounded-md">
                  Alluvial Areas
                </div>
                {grouped.alluvial.map((formation) => (
                  <button
                    key={formation.id}
                    type="button"
                    onClick={() => handleSelect(formation.id)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-sans text-left transition-colors cursor-pointer ${
                      selectedId === formation.id && !isCustomYield
                        ? 'bg-sky-50 text-sky-950 font-medium'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate pr-4">{formation.name}</span>
                    <span className="font-mono text-slate-500 text-[10px] bg-slate-100 px-1.5 py-0.5 rounded shrink-0">
                      Sy: {formation.recommendedYield}%
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Hard Rock Category */}
            {grouped.hardRock.length > 0 && (
              <div className="p-1">
                <div className="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-widest bg-slate-50/50 rounded-md">
                  Hard Rock Areas
                </div>
                {grouped.hardRock.map((formation) => (
                  <button
                    key={formation.id}
                    type="button"
                    onClick={() => handleSelect(formation.id)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-sans text-left transition-colors cursor-pointer ${
                      selectedId === formation.id && !isCustomYield
                        ? 'bg-sky-50 text-sky-950 font-medium'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate pr-4">{formation.name}</span>
                    <span className="font-mono text-slate-500 text-[10px] bg-slate-100 px-1.5 py-0.5 rounded shrink-0">
                      Sy: {formation.recommendedYield}%
                    </span>
                  </button>
                ))}
              </div>
            )}

            {filteredFormations.length === 0 && (
              <div className="px-4 py-6 text-center text-xs text-slate-400 font-sans">
                No matching formations found
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
