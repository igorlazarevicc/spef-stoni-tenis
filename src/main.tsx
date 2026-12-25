import { render } from 'preact';
import { applyTheme, load } from './state';
import { App } from './ui/app';
import './ui/fonts.css';
import './ui/styles.css';

applyTheme();
render(<App />, document.getElementById('app')!);
load();
