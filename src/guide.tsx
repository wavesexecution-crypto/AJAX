import './guide.css'
import GuideApp from './GuideApp.tsx'
import { mount } from './mount.tsx'

// Taken before React clears the page, so each guide is written once, in its own HTML file.
const words = document.getElementById('guide')!.innerHTML

mount(<GuideApp words={words} />)
