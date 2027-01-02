# Music from Airports

Music from Airports is a data-driven MIDI sequencer. It turns airport weather observations and nearby aircraft activity into slowly evolving note sequences and MIDI clock for an ambient modular patch or another MIDI instrument. It sends MIDI information; it does not generate audio.

Runs on Node.js 20.11 or newer. Simulation is the default, so no MIDI device is needed to try it.

## How the sequencer works

1. Fetch the latest weather and a snapshot of nearby aircraft for the selected airport.
2. Use temperature and the selected scale to choose a register and pitches; use humidity for the overall velocity level.
3. Use climbing and descending aircraft counts to set the number of right- and left-hand notes, and airborne traffic to vary their timing.
4. Schedule 16-beat phrases on a MIDI clock. Wind changes both the clock tempo and note lengths.
5. Send notes and clock to the selected MIDI outputs, or log simulated notes. Refresh the data periodically while playback continues.

By default, channel 1 plays the higher, generally busier right-hand part, channel 2 plays the lower left-hand part, and channel 10 provides an additional right-hand-profile voice for another instrument. See [MIDI signals and data mapping](#midi-signals-and-data-mapping) for the exact rules and data limitations.

## Get started

On Windows 11 or Raspberry Pi OS, install a supported Node.js version, open a terminal in this directory, and run:

```sh
npm install
npm start -- --once
```

This fetches weather and nearby aircraft data for Portland (PDX) and prints one simulated note on each configured channel. Run `npm start` for continuous playback; stop with Ctrl+C. Internet access is required; neither data service needs an API key.

Choose another airport by changing `"airport": "PDX"` in [config.json](./config.json) to a code in [airports.json](./airports.json), such as `SFO` or `LAX`. The list contains 52 curated US airports, enough to choose a different one each week of the year. Each entry gives the airport name, NWS weather station and coordinates used for the aircraft search. Airport identifiers and coordinates were cross-checked against the public-domain [OurAirports data](https://ourairports.com/data/).

This is not an exhaustive list of airports with weather and nearby aircraft data. Other airports may work if they have a suitable NWS station and ADS-B coverage, but they must first be added to the list with their station and coordinates; data availability varies. The app accepts only these listed, uppercase codes. **Migration:** replace the old `"station": "KPDX"` entry with `"airport": "PDX"`; a station-only config no longer starts. Airport selection is manual: edit the config and restart the app when changing airports.

On December 26, 2026, the app's live checks received complete weather and aircraft responses for eight airports. Ten airports returned incomplete weather observations, and adsb.lol rate-limited the aircraft checks for 42 airports, so those aircraft responses could not be verified. These are point-in-time results, not a guarantee of future availability; an aircraft rate limit can prevent startup.

### MIDI output ports

Connect a MIDI interface to the computer and connect its output to your MIDI device, such as the Black MIDI-CV V2. The interface and its outputs must be visible to the operating system.

List the MIDI outputs visible to the computer:

```sh
npm start -- --list-ports
```

Choose one output by its **listed** number or exact name, or choose multiple outputs by their exact names:

```sh
npm start -- --port-index 2
npm start -- --port "Exact MIDI output name"
npm start -- --port "First MIDI output,Second MIDI output,Third MIDI output"
```

These are alternatives, not commands to run together. Separate multiple output names with commas; every selected output receives the same notes on their respective channels, along with MIDI clock messages. A complete exact name takes precedence over splitting on commas. Names containing commas cannot be included in a multi-output selection; select them individually by exact name or `--port-index`. Add `--once` to send just one note on each channel. List numbers are assigned by the app and can change when devices are connected or disconnected; they do not necessarily match physical jack numbers. Check the operating system's port names and the interface's documentation to identify the right jack. The app displays each selected output name when it opens it, and refuses ambiguous duplicate names.

For example, the [ESI M4U eX](https://www.esi-audio.com/products/m4uex/) provides multiple MIDI jacks and detects each jack's direction automatically; its separate USB hub sockets are not MIDI jacks. Connect the desired jacks to your devices and use their listed output names to send to several at once.

The MIDI-CV V2 manual specifies a 4-pulses-per-beat CLK output; patch CLK to a clock input on another module. See [MIDI signals and data mapping](#midi-signals-and-data-mapping) for clock speed and note details. The clock output has not been tested with the physical module.

Real MIDI output has not been tested with the M4U eX or the physical module. JZZ's native MIDI backend must be supported by your Node.js installation and system; Raspberry Pi OS needs an available ALSA sequencer.

Choose the MIDI channels in [config.json](./config.json), for example `"channels": [1, 2, 10]`, and configure the Black MIDI-CV V2 for **two independent MIDI channels**, 1 and 2. See the [local hardware reference](./docs/black-midi-cv-v2.md) and the [manufacturer's instructions and manual](https://www.ericasynths.lv/black-midi-cv-v2-69/). The module is duophonic and cannot provide an additional independent voice for channel 10; use another compatible instrument for it. Connect the two pitch CV and gate outputs to your oscillators and envelopes as appropriate. For humidity-influenced impact, configure MOD for velocity and patch it to the desired CV input through an attenuator. The module has one MOD output, not one per voice; its response to velocity on each channel has not been tested with the physical module. Start with low volume and modest modulation.

If both gates respond to each note, check that the module is programmed for two separate MIDI channels, not just two voices. The manufacturer's FAQ on the linked page describes assigning channels 1 and 2. Run with `--once` and your chosen MIDI output to check the gates: channel 1 should finish before channel 2 starts.

## MIDI signals and data mapping

The app sends identical messages to every selected MIDI output. It sends a note stream on each configured channel (provided configuration: 1, 2 and 10), plus system-wide clock messages. MIDI supports 16 channels per connection; choose one to 16 distinct channels. Humidity sets the overall Note On velocity level, which then varies from note to note; the app does **not** send MIDI CC, pitch bend, aftertouch or other modulation messages. The actual sound, envelope and response to MIDI messages depend on the receiving synth and patch. Some instruments treat MIDI channel 10 as percussion, so its notes may select drum sounds instead of pitched notes.

### Where the data comes from

The [National Weather Service API](https://www.weather.gov/documentation/services-web-api) supplies the latest observation at the selected airport's station: temperature in °C, wind speed in km/h and relative humidity as a percentage. All listed airports are in the United States because the app uses NWS stations.

[adsb.lol](https://www.adsb.lol/) supplies a snapshot of aircraft positions within **25 nautical miles** of the selected airport's coordinates using its [point API](https://api.adsb.lol/docs). This is nearby air traffic, **not an airport arrival/departure list**: aircraft may be overflying, using a different airport, or missing because of reception gaps. Coverage and traffic vary; an empty snapshot is valid and does not prove that the airspace is empty. The airport list identifies supported search areas, not a guarantee of observations or aircraft at every moment. adsb.lol's API data is provided under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/); see its [license and terms](https://www.adsb.lol/docs/privacy-license).

For each snapshot, the app counts aircraft only if they have numeric barometric altitude and position and their position was last seen within 60 seconds. Aircraft reported on the ground, without those fields, or with an older position are excluded. Of those airborne aircraft, a barometric vertical rate of at least +500 feet/minute counts as **climbing**, and at most −500 feet/minute counts as **descending**. Aircraft between those thresholds or with no numeric vertical rate count toward the airborne total but not either direction. A climb is not necessarily a departure, and a descent is not necessarily an arrival.

Playback starts only after **both** initial requests succeed. Missing or invalid weather measurements are logged and replaced individually with 12 °C, 1 km/h wind, or 50% humidity; valid zeroes are retained. A missing or invalid observation timestamp is reported as unknown. It then requests both sources every `pollMinutes` (default 10). They refresh independently: a failure or older timestamp from either source retains that source's last accepted data while the other can update. If either weather timestamp is unknown, the observations cannot be ordered and the latest response is accepted. Errors are logged, and weather over three hours old or an aircraft snapshot over 30 minutes old is flagged. Repeated timestamps are accepted; they do not imply that individual weather observations or aircraft have changed. The displayed aircraft time is the API's snapshot time, while the 60-second filter uses the API's per-aircraft position age.

The keyless adsb.lol tier currently allows 500 metered requests per day per IP, shared with other users of that IP; see its [API documentation](https://api.adsb.lol/docs) for current limits and terms. At the minimum four-minute polling interval, continuous playback makes approximately 360 aircraft requests per day plus startup requests after restarts. NWS also applies rate limits but does not publish a numerical limit; see its [API documentation](https://www.weather.gov/documentation/services-web-api). Rate limiting or other outages will trigger the last-snapshot behavior above. Neither source is guaranteed to be available, complete, or timely.

New readings affect the next 16-beat phrase. Wind also affects subsequent clock ticks immediately, so the real-time length of a sounding gate can change with the tempo.

### Notes and gates

Each phrase lasts **16 MIDI-clock beats**. Channel 1 is the right hand and channel 2 the left. Additional channels use alternating profiles by their position in `channels`, except that channels 1 and 2 always retain their respective roles. Channel 10 therefore follows the right-hand profile in `[1, 2, 10]`, with independent note choices. Each voice is monophonic, though voices can overlap.

- **Temperature:** Clamp −17.78 to 37.78 °C to eight equal bands of approximately 6.94 °C. These select octave indices 0–7, where index 0 contains MIDI notes 0–11. The right hand uses at least index 1; the left uses the octave directly below it. A phrase has a 25% chance of shifting both hands one adjacent octave up or down, bounded by the range and `maxNote`. The lowest two temperature bands can therefore use the same pair of octaves. The shared `maxNote` ceiling can also limit the higher bands.
- **Scale and harmony:** The pitch class of `centerNote` sets the key. An initial scale is selected randomly; each successful weather poll selects a different configured scale when possible, even for an unchanged or older observation. A failed poll keeps it. The next phrase uses the selected scale. The left hand starts each phrase on the key's root, then plays randomly selected scale notes in its octave. The right hand plays scale notes in the octave above; consecutive notes in a voice differ.
- **Flights:** Descending aircraft set the left-hand note count, clamped to 1–4 per phrase. Climbing aircraft set the right-hand count, clamped to 1–8 and raised if necessary to at least one more than the left. If both counts are zero, both play one note. Notes are distributed over the phrase's beats.
- **Human timing:** Airborne aircraft add a random delay to each note after the first in a phrase, up to a limit that scales from 0 ms at zero aircraft to 25 ms at 20 or more. The limit is the same at every tempo. Phrase-start notes, MIDI clock and Note Off stay on the clock grid.
- **Wind:** Each gate lasts a fraction of the interval until that voice's next note: 100% at 0 km/h, decreasing linearly to 25% at 60 km/h or above. At least one clock tick separates a gate from the next note to allow retriggering. Wind also controls clock tempo below.
- **Velocity:** Humidity, clamped to 0–100%, sets a base level of `50 + 42 × humidity / 100` (50–92). Each note then adds a slow swell of up to ±22 that repeats every 40 beats (2½ phrases), an accent of 5 on each voice's first note in a phrase, and a random variation of up to ±8. Results are rounded, so velocities range from 20 to 127. The module's MOD output must be configured for velocity. Velocity does not change during a sounding note.

The app sends **Note Off** for each sounding note, including on shutdown. In `--once` mode the first configured channel plays for approximately one beat, followed by one note on each remaining channel; the normal phrase density, swing and wind gate lengths are not used in that check.

The MIDI-CV V2 specifies a 0–8 V CV range, but this app's MIDI octave indices do not establish which MIDI note corresponds to a particular output voltage. The physical mapping and usable oscillator range have not been verified. Check them at low volume and adjust `maxNote` before using the full range.

### MIDI clock

The app sends **Start** (`0xFA`) when playback begins, **Timing Clock** (`0xF8`) continuously at 24 ticks per beat, and **Stop** (`0xFC`) when playback ends. These messages have no MIDI channel and are sent to every selected output. Simulation logs start, stop and tempo rather than each tick. In `--once` mode, the clock runs while the notes play.

With wind in km/h clamped to 0–60, the calculation is:

```text
reference interval (ms) = round(18000 - 180 × wind)
BPM = 60000 × clockBeatsPerNote / (reference interval × clockDivider)
tick interval (ms) = 60000 / (BPM × 24)
```

With the default `clockBeatsPerNote` of 16 and `clockDivider` of 2, this gives approximately **26.7 BPM** when calm and **66.7 BPM** at 60 km/h or higher. The MIDI-CV V2's documented four CLK pulses per beat would correspond to approximately 107–267 pulses per minute at those tempos. The app attempts to pace ticks at the calculated interval, though operating-system scheduling can introduce jitter.

Adjust `clockDivider` (a whole number from 1 to 32) in [config.json](./config.json): 1 removes the division, 2 halves the base tempo, and 4 quarters it. Older configs without this setting default to 2. `clockBeatsPerNote` (also 1–32) scales the base tempo: 8 halves it and 32 doubles it relative to 16. Despite the setting's name, phrases always contain 16 beats. Notes are scheduled from the same clock ticks sent to the MIDI outputs.

Edit [config.json](./config.json) before starting: `airport` (a code in [airports.json](./airports.json)), `centerNote` (provided config: `C3`; its pitch class sets the key), `maxNote` (provided config: `B6`; defaults to `C4` if omitted), a non-empty `scale` array of Tonal scale names (for example `["major pentatonic", "dorian", "minor pentatonic"]`), distinct MIDI `channels` (1–16), and `pollMinutes` (4–1440). A single scale keeps the same scale throughout; existing configurations with a single scale string are also supported. C4 is MIDI note 60. `maxNote` must be at least `B0`, leaving two complete MIDI octaves; only complete octaves below the ceiling are used, so an octave above `B6` is not used even with a higher ceiling. Lower notes may sound different or fall outside the useful range of your synth; start with low volume. `userAgent` identifies the app to NWS; consider adding a contact URL or email in that string as recommended by [NWS](https://www.weather.gov/documentation/services-web-api).

The app uses weather measurements only in the expected NWS units and requires a valid aircraft response containing a timestamp and aircraft array. An unavailable initial response from either service or an invalid aircraft response stops startup with an error. This app is for music, not aviation, weather, medical or safety decisions.

## Tests

```sh
npm test
```
