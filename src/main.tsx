import React from 'react';
import ReactDOM from 'react-dom/client';
import './tailwind.css';
import './index.css';
import App from './App';
import WannaDashboard from './components/WannaDashboard';
import WannaFeedbackHost from './components/WannaFeedbackHost';
import { useEmulators } from './lib/firebase';
import { resetStudyProgress, studyKey } from './lib/study';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <React.Suspense
      fallback={
        <div role="status" className="p-10 text-amber-100">
          กำลังเตรียมบทเรียน…
        </div>
      }
    >
      {useEmulators ? (
        <App />
      ) : (
        <>
          <WannaDashboard
            session={{ uid: null, email: studyKey, isGuest: true }}
            onLogout={resetStudyProgress}
          />
          <WannaFeedbackHost />
        </>
      )}
    </React.Suspense>
  </React.StrictMode>,
);
