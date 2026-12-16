import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  inMemoryPersistence,
  setPersistence,
  type Auth,
} from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';

// The published edition only connects to local emulators. No project credentials,
// analytics, third-party identity provider or production fallback are included.
export const useEmulators = import.meta.env.VITE_USE_EMULATORS === 'true';

function localServices() {
  const app = initializeApp({ projectId: 'demo-wanna', apiKey: 'demo-only', appId: 'demo-wanna' });
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: false });
  void setPersistence(auth, inMemoryPersistence);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  return { auth, db };
}

function disabled<T extends object>(): T {
  return new Proxy({} as T, {
    get() {
      throw new Error('Account services are off in local study mode.');
    },
  });
}

const services = useEmulators ? localServices() : undefined;
export const auth = services?.auth ?? disabled<Auth>();
export const db = services?.db ?? disabled<Firestore>();
