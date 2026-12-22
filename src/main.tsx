import '@fontsource-variable/hanken-grotesk/wght.css'
import { render } from 'preact'
import { App } from './app'
import { ignoreStrayDrops } from './ui/FileDrop'
import './ui/styles.css'

ignoreStrayDrops()
render(<App />, document.getElementById('app')!)
