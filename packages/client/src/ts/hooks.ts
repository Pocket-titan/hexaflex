import { useCallback, useEffect, useState, type DependencyList } from 'react';
import { Server } from 'types';
import { useSocket } from '../state/useSocket';
import { useParams } from 'react-router-dom';

function useListener<T extends Server.EventType>(
  eventType: T,
  listener: Server.EventHandler<T>,
  deps: DependencyList = []
) {
  const callback = useCallback(listener, deps);

  useEffect(() => {
    const { socket } = useSocket.getState();

    socket.on(eventType, ((event: Server.Event<T>) => {
      callback(event);
    }) as any);

    return () => {
      socket.off(eventType, callback as any);
    };
  }, [eventType, callback]);
}

function useGameId() {
  const { id } = useParams();
  return id!;
}

function useLocalStorage<T>(key: string, initialValue: T): [T, (value: T) => void] {
  const [storedValue, setStoredValue] = useState<T>(() => {
    if (typeof window === 'undefined') {
      return initialValue;
    }

    try {
      const item = window.localStorage.getItem(key);
      return item ? JSON.parse(item) : initialValue;
    } catch (error) {
      console.error(error);
      return initialValue;
    }
  });

  const setValue = (value: T) => {
    try {
      const valueToStore = value instanceof Function ? value(storedValue) : value;
      setStoredValue(valueToStore);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(key, JSON.stringify(valueToStore));
      }
    } catch (error) {
      console.error(error);
    }
  };

  return [storedValue, setValue];
}

export { useListener, useGameId, useLocalStorage };
