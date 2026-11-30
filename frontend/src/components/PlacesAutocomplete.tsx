/**
 * <PlacesAutocomplete /> — Google-powered address typeahead.
 *
 * Calls the backend proxy (/api/v1/google-maps/autocomplete) so the API key
 * never touches the browser. When a suggestion is selected, fetches place
 * details to get the exact lat/lng.
 */
import { useState, useRef, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import { MapPin, Loader2, X } from 'lucide-react';
import clsx from 'clsx';

export interface PlaceResult {
  address: string;
  lat: number;
  lng: number;
}

interface Prediction {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
}

interface PlacesAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  onPlaceSelect?: (place: PlaceResult) => void;
  placeholder?: string;
  hasError?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
}

let sessionTokenCounter = 0;
function newSessionToken() {
  sessionTokenCounter += 1;
  return `${Date.now()}-${sessionTokenCounter}`;
}

export default function PlacesAutocomplete({
  value,
  onChange,
  onPlaceSelect,
  placeholder = '123 Main St, City, State ZIP',
  hasError = false,
  disabled = false,
  id,
  className,
}: PlacesAutocompleteProps) {
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const [sessionToken] = useState(newSessionToken);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();
  const suppressFetchRef = useRef(false);

  const fetchPredictions = useCallback(
    async (input: string) => {
      if (input.length < 3) {
        setPredictions([]);
        setIsOpen(false);
        return;
      }
      setIsLoading(true);
      try {
        const { data } = await api.get('/google-maps/autocomplete', {
          params: { input, sessiontoken: sessionToken },
        });
        const preds: Prediction[] = data.predictions ?? [];
        setPredictions(preds);
        setIsOpen(preds.length > 0);
        setHighlightIndex(-1);
      } catch {
        setPredictions([]);
        setIsOpen(false);
      } finally {
        setIsLoading(false);
      }
    },
    [sessionToken]
  );

  const handleInputChange = (text: string) => {
    onChange(text);
    if (suppressFetchRef.current) {
      suppressFetchRef.current = false;
      return;
    }
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchPredictions(text), 300);
  };

  const handleSelect = async (pred: Prediction) => {
    suppressFetchRef.current = true;
    onChange(pred.description);
    setPredictions([]);
    setIsOpen(false);
    if (!onPlaceSelect) return;
    try {
      const { data } = await api.get('/google-maps/place-details', {
        params: { place_id: pred.placeId, sessiontoken: sessionToken },
      });
      if (data.lat != null && data.lng != null) {
        onPlaceSelect({
          address: data.formattedAddress ?? pred.description,
          lat: data.lat,
          lng: data.lng,
        });
      }
    } catch {
      // Still set the address text even if details fail
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen || predictions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIndex((i) => (i < predictions.length - 1 ? i + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex((i) => (i > 0 ? i - 1 : predictions.length - 1));
    } else if (e.key === 'Enter' && highlightIndex >= 0) {
      e.preventDefault();
      handleSelect(predictions[highlightIndex]);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => () => clearTimeout(debounceRef.current), []);

  return (
    <div ref={wrapperRef} className="relative">
      <div className="relative">
        <MapPin size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" />
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => handleInputChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => predictions.length > 0 && setIsOpen(true)}
          placeholder={placeholder}
          disabled={disabled}
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          className={clsx(
            'w-full rounded-lg border bg-[hsl(var(--background))] pl-9 pr-8 py-2 text-sm text-text-primary placeholder-[hsl(var(--text-tertiary))] transition-colors focus:outline-none focus:ring-1',
            hasError
              ? 'border-red focus:border-red focus:ring-red/20'
              : 'border-border focus:border-primary focus:ring-primary/20',
            className
          )}
        />
        {isLoading && (
          <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-text-tertiary" />
        )}
        {!isLoading && value && (
          <button
            type="button"
            onClick={() => { onChange(''); setPredictions([]); setIsOpen(false); }}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-text-tertiary hover:text-text-secondary"
            aria-label="Clear address"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {isOpen && predictions.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-50 mt-1 w-full overflow-hidden rounded-lg border border-border bg-[hsl(var(--background-card))] shadow-lg"
        >
          {predictions.map((pred, i) => (
            <li
              key={pred.placeId}
              role="option"
              aria-selected={i === highlightIndex}
              onMouseDown={() => handleSelect(pred)}
              onMouseEnter={() => setHighlightIndex(i)}
              className={clsx(
                'flex cursor-pointer items-start gap-2.5 px-3 py-2.5 text-sm transition-colors',
                i === highlightIndex
                  ? 'bg-[hsl(var(--background-accent))]'
                  : 'hover:bg-[hsl(var(--background-accent))]'
              )}
            >
              <MapPin size={14} className="mt-0.5 shrink-0 text-primary" />
              <div className="min-w-0">
                <span className="font-medium text-text-primary">{pred.mainText}</span>
                {pred.secondaryText && (
                  <span className="ml-1 text-text-tertiary">{pred.secondaryText}</span>
                )}
              </div>
            </li>
          ))}
          <li className="border-t border-border px-3 py-1.5 text-[10px] text-text-tertiary text-right">
            Powered by Google
          </li>
        </ul>
      )}
    </div>
  );
}
