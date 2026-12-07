'use client';

import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icons';
import { useApp } from './AppProviders';
import type { Settings } from '@/lib/settings';

export function VoiceSettings() {
  const { settings, notify, setSetting } = useApp();
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [testText, setTestText] = useState('This is a test of the text to speech system.');

  useEffect(() => {
    if ('speechSynthesis' in window) {
      const loadVoices = () => {
        setVoices(window.speechSynthesis.getVoices());
      };
      loadVoices();
      window.speechSynthesis.onvoiceschanged = loadVoices;
      return () => {
        window.speechSynthesis.onvoiceschanged = null;
      };
    }
  }, []);

  const filteredVoices = voices.filter((v) => v.lang.startsWith(settings.voiceLang.split('-')[0]));

  const testVoice = (voice: SpeechSynthesisVoice) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(testText);
      utterance.voice = voice;
      utterance.rate = settings.voiceRate;
      utterance.pitch = settings.voicePitch;
      utterance.volume = settings.voiceVolume;
      window.speechSynthesis.speak(utterance);
    }
  };

  return (
    <div className='space-y-6'>
      <div className='card p-4'>
        <div className='flex items-center gap-2 mb-4'>
          <span style={{ color: 'var(--accent)' }}><Icon name='mic' size={20} /></span>
          <h3 className='text-lg font-semibold'>Voice Input (Speech Recognition)</h3>
        </div>
        <div className='grid gap-4 sm:grid-cols-2'>
          <div>
            <label className='block text-sm font-medium mb-2'>Language</label>
            <select
              value={settings.voiceLang}
              onChange={(e) => setSetting('voiceLang', e.target.value)}
              className='field w-full'
            >
              <option value='en-US'>English (US)</option>
              <option value='en-GB'>English (UK)</option>
              <option value='es-ES'>Spanish</option>
              <option value='fr-FR'>French</option>
              <option value='de-DE'>German</option>
              <option value='it-IT'>Italian</option>
              <option value='pt-PT'>Portuguese</option>
              <option value='ja-JP'>Japanese</option>
              <option value='ko-KR'>Korean</option>
              <option value='zh-CN'>Chinese (Simplified)</option>
              <option value='zh-TW'>Chinese (Traditional)</option>
              <option value='ru-RU'>Russian</option>
              <option value='ar-SA'>Arabic</option>
              <option value='hi-IN'>Hindi</option>
            </select>
          </div>
          <div>
            <label className='block text-sm font-medium mb-2'>Engine</label>
            <select
              value={settings.voiceEngine}
              onChange={(e) => setSetting('voiceEngineV2', e.target.value as 'browser' | 'elevenlabs')}
              className='field w-full'
            >
              <option value='browser'>Browser Native (Free)</option>
              <option value='elevenlabs'>ElevenLabs (Requires API Key)</option>
            </select>
          </div>
        </div>
        <p className='text-sm text-[color:var(--muted)] mt-2'>
          Uses browser-native Web Speech API. Free, works offline after first load. 
          For higher quality, configure ElevenLabs API key in environment variables.
        </p>
      </div>

      <div className='card p-4'>
        <div className='flex items-center gap-2 mb-4'>
          <span style={{ color: 'var(--accent)' }}><Icon name='speaker' size={20} /></span>
          <h3 className='text-lg font-semibold'>Text to Speech</h3>
        </div>
        <div className='grid gap-4 sm:grid-cols-2'>
          <div>
            <label className='block text-sm font-medium mb-2'>
              Voice ({filteredVoices.length} available)
            </label>
            <select
              value={settings.voiceName || ''}
              onChange={(e) => setSetting('voiceName', e.target.value || undefined)}
              className='field w-full'
            >
              <option value=''>Default (System)</option>
              {filteredVoices.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name} ({v.lang}){v.default ? ' — Default' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className='block text-sm font-medium mb-2'>
              Rate: {settings.voiceRate.toFixed(1)}x
            </label>
            <input
              type='range'
              min='0.5'
              max='2'
              step='0.1'
              value={settings.voiceRate}
              onChange={(e) => setSetting('voiceRate', parseFloat(e.target.value))}
              className='w-full'
            />
          </div>
          <div>
            <label className='block text-sm font-medium mb-2'>
              Pitch: {settings.voicePitch.toFixed(1)}
            </label>
            <input
              type='range'
              min='0.5'
              max='2'
              step='0.1'
              value={settings.voicePitch}
              onChange={(e) => setSetting('voicePitch', parseFloat(e.target.value))}
              className='w-full'
            />
          </div>
          <div>
            <label className='block text-sm font-medium mb-2'>
              Volume: {Math.round(settings.voiceVolume * 100)}%
            </label>
            <input
              type='range'
              min='0'
              max='1'
              step='0.1'
              value={settings.voiceVolume}
              onChange={(e) => setSetting('voiceVolume', parseFloat(e.target.value))}
              className='w-full'
            />
          </div>
        </div>
        <div className='mt-4'>
          <label className='block text-sm font-medium mb-2'>Test Text</label>
          <textarea
            value={testText}
            onChange={(e) => setTestText(e.target.value)}
            rows={3}
            className='field w-full'
            placeholder='Enter text to test the selected voice...'
          />
        </div>
        <div className='flex gap-2 mt-3'>
          {voices.length > 0 && filteredVoices.map((v) => (
            <button
              key={v.name}
              onClick={() => testVoice(v)}
              className='ghost-btn rounded-lg px-3 py-2 text-sm flex-1 flex items-center gap-2'
              style={{ flex: '1' }}
            >
              <Icon name='speaker' size={14} />
              <span className='truncate'>{v.name}</span>
            </button>
          ))}
        </div>
        <p className='text-sm text-[color:var(--muted)] mt-2'>
          Uses browser-native SpeechSynthesis API. Voice availability depends on OS/browser.
        </p>
      </div>

      <div className='card p-4'>
        <div className='flex items-center gap-2 mb-4'>
          <span style={{ color: 'var(--accent)' }}><Icon name='image' size={20} /></span>
          <h3 className='text-lg font-semibold'>Image Generation</h3>
        </div>
        <div className='grid gap-4 sm:grid-cols-2'>
          <div>
            <label className='block text-sm font-medium mb-2'>Default Size</label>
            <select
              value={settings.imageSize}
              onChange={(e) => setSetting('imageSize', e.target.value as Settings['imageSize'])}
              className='field w-full'
            >
              <option value='512x512'>512x512 (Fast)</option>
              <option value='768x768'>768x768</option>
              <option value='1024x1024'>1024x1024 (Quality)</option>
              <option value='1024x576'>1024x576 (Landscape)</option>
              <option value='576x1024'>576x1024 (Portrait)</option>
            </select>
          </div>
          <div>
            <label className='block text-sm font-medium mb-2'>Default Steps</label>
            <select
              value={settings.imageSteps}
              onChange={(e) => setSetting('imageSteps', parseInt(e.target.value))}
              className='field w-full'
            >
              <option value='20'>20 (Fast)</option>
              <option value='30'>30 (Balanced)</option>
              <option value='50'>50 (Quality)</option>
            </select>
          </div>
        </div>
        <p className='text-sm text-[color:var(--muted)] mt-2'>
          Uses free-tier image generation providers. Quality/speed trade-off controlled by steps.
        </p>
      </div>

      <div className='card p-4'>
        <div className='flex items-center gap-2 mb-4'>
          <span style={{ color: 'var(--accent)' }}><Icon name='bell' size={20} /></span>
          <h3 className='text-lg font-semibold'>Push Notifications</h3>
        </div>
        <div className='space-y-4'>
          <div>
            <label className='flex items-center gap-3 cursor-pointer'>
              <input
                type='checkbox'
                checked={settings.pushNotifications}
                onChange={(e) => setSetting('pushNotifications', e.target.checked)}
                className='checkbox'
              />
              <div>
                <div className='font-medium text-[14px]'>Enable Push Notifications</div>
                <div className='text-xs text-[color:var(--muted)]'>Receive notifications even when the app is closed</div>
              </div>
            </label>
          </div>
          <p className='text-sm text-[color:var(--muted)]'>
            Requires HTTPS (works on Vercel). Uses Web Push API with VAPID keys.
            Set NEXT_PUBLIC_VAPID_PUBLIC_KEY environment variable to enable.
          </p>
        </div>
      </div>
    </div>
  );
}