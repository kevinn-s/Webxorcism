import './styles/main.css';
import backdropUrl from '../assets/background/monitor_level_10_light.png?url';
import { mountScene } from './scene/scene';

// M1: show the vendored Windows 98 desktop inside the monitor screen.
mountScene({
  backdropUrl,
  desktopUrl: `${import.meta.env.BASE_URL}desktop/index.html`,
});
