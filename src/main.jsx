// Entry point: Vite loads this file first. It pulls in the CSS and draws <App /> into <div id="root">.
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(<App />);
