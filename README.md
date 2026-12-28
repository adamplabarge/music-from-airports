# Music from Airports

Turn airport weather observations and nearby aircraft activity into slowly moving MIDI voices for an ambient modular patch. Runs on Node.js 20.11 or newer. Simulation is the default, so no MIDI device is needed to try it.

## Get started

On Windows 11 or Raspberry Pi OS, install a supported Node.js version, open a terminal in this directory, and run:

```sh
npm install
npm start -- --once
```

This fetches weather and nearby aircraft data for Portland (PDX) and prints one simulated note on each channel. Run `npm start` for continuous playback; stop with Ctrl+C. Internet access is required; neither data service needs an API key.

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

Choose the MIDI channels in [config.json](./config.json), for example `"channels": [1, 2, 10]`, and configure the Black MIDI-CV V2 for **two independent MIDI channels** to match two of them. See the [manufacturer's instructions and manual](https://www.ericasynths.lv/black-midi-cv-v2-69/). The module is duophonic and cannot provide an additional independent voice for channel 10; use another compatible instrument for it. Connect the two pitch CV and gate outputs to your oscillators and envelopes as appropriate. For data-influenced tone, configure MOD for velocity and patch it to a filter CV input through an attenuator; alternatively, mult a pitch CV to the filter's tracking/CV input. The module has one MOD output, not one per voice; its response to velocity on each channel has not been tested with the physical module. Start with low volume and modest modulation.

If both gates respond to each note, check that the module is programmed for two separate MIDI channels, not just two voices. The manufacturer's FAQ on the linked page describes assigning channels 1 and 2. Run with `--once` and your chosen MIDI output to check the gates: channel 1 should finish before channel 2 starts.

## MIDI signals and data mapping

The app sends identical messages to every selected MIDI output. It sends an independent note stream on each configured channel (provided configuration: 1, 2 and 10), plus system-wide clock messages. MIDI supports 16 channels per connection; choose one to 16 distinct channels. The app does **not** send MIDI CC, pitch bend, aftertouch or other modulation messages. The actual sound, envelope and response to MIDI messages depend on the receiving synth and patch. Some instruments treat MIDI channel 10 as percussion, so its notes may select drum sounds instead of pitched notes.

### Where the data comes from

The [National Weather Service API](https://www.weather.gov/documentation/services-web-api) supplies the latest observation at the selected airport's station: temperature in °C, wind speed in km/h and relative humidity as a percentage. All listed airports are in the United States because the app uses NWS stations.

[adsb.lol](https://www.adsb.lol/) supplies a snapshot of aircraft positions within **25 nautical miles** of the selected airport's coordinates using its [point API](https://api.adsb.lol/docs). This is nearby air traffic, **not an airport arrival/departure list**: aircraft may be overflying, using a different airport, or missing because of reception gaps. Coverage and traffic vary; an empty snapshot is valid and does not prove that the airspace is empty. The airport list identifies supported search areas, not a guarantee of observations or aircraft at every moment. adsb.lol's API data is provided under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/); see its [license and terms](https://www.adsb.lol/docs/privacy-license).

For each snapshot, the app counts aircraft only if they have numeric barometric altitude and position and their position was last seen within 60 seconds. Aircraft reported on the ground, without those fields, or with an older position are excluded. Of those airborne aircraft, a barometric vertical rate of at least +500 feet/minute counts as **climbing**, and at most −500 feet/minute counts as **descending**. Aircraft between those thresholds or with no numeric vertical rate count toward the airborne total but not either direction. A climb is not necessarily a departure, and a descent is not necessarily an arrival.

Playback starts only after **both** initial requests succeed. Missing or invalid weather measurements are logged and replaced individually with 12 °C, 1 km/h wind, or 50% humidity; valid zeroes are retained. A missing or invalid observation timestamp is reported as unknown. It then requests both sources every `pollMinutes` (default 10). They refresh independently: a failure or older timestamp from either source retains that source's last accepted data while the other can update. If either weather timestamp is unknown, the observations cannot be ordered and the latest response is accepted. Errors are logged, and weather over three hours old or an aircraft snapshot over 30 minutes old is flagged. Repeated timestamps are accepted; they do not imply that individual weather observations or aircraft have changed. The displayed aircraft time is the API's snapshot time, while the 60-second filter uses the API's per-aircraft position age.

The keyless adsb.lol tier currently allows 500 metered requests per day per IP, shared with other users of that IP; see its [API documentation](https://api.adsb.lol/docs) for current limits and terms. At the minimum four-minute polling interval, continuous playback makes approximately 360 aircraft requests per day plus startup requests after restarts. NWS also applies rate limits but does not publish a numerical limit; see its [API documentation](https://www.weather.gov/documentation/services-web-api). Rate limiting or other outages will trigger the last-snapshot behavior above. Neither source is guaranteed to be available, complete, or timely.

New readings affect subsequent notes and, for wind, subsequent clock ticks. They do not interrupt a sounding note or reschedule a delay already in progress.

### Notes and gates

For each configured channel, the app generates an independent voice, sends **Note On** with a flight-dependent velocity and, after the note duration, **Note Off** for the same note. On the MIDI-CV V2 these normally raise and lower that voice's gate; the CV output represents its pitch. The first channel starts immediately and the others start after its first gate ends; later notes on different channels can overlap. In `--once` mode each channel plays one note.

Voice profiles alternate in the order listed in `channels`: positions 1, 3, 5 and so on use the voice 1 profile below; positions 2, 4, 6 and so on use voice 2. Thus channel 10 uses voice 1's profile in `[1, 2, 10]`, but has its own note choices and schedule. Reordering channels changes their assigned profiles.

- **Pitch range:** Voice 1 is centered at `centerNote`; voice 2 is centered one octave lower. Each voice's candidate range extends two octaves below to one octave above its center, limited to MIDI notes 0–127 and the shared `maxNote` ceiling. Only notes in the selected scale are candidates.
- **Scale:** The app picks an initial scale at random from `scale`. After each successful poll, it randomly picks a different configured scale when possible, even if the returned observation is unchanged or older. A failed poll keeps the current scale. All voices use the selected scale for their next notes.
- **Temperature and flight direction:** Start with the voice's center and add `(temperature - 12) / 2` semitones, clamped to −8 through +8. For voice 1, add another 0.5 semitone per climbing aircraft, up to 12 aircraft (+6 semitones). For voice 2, subtract 0.5 semitone per descending aircraft, up to 12 (−6 semitones). For example, at 12 °C, six climbing aircraft move voice 1's target up three semitones; four descending aircraft move voice 2's target down two. The target can lie between notes or outside the allowed note range: it is a bias, not a fixed note. After excluding the voice's previous three notes, each candidate has weight `1 / (1 + 0.35 × distance from target + 0.2 × distance from previous note)`. A weighted random draw selects the note. Distances are in semitones; the first previous note is the voice's center. Consequently more climbing or descending aircraft influence the probability of higher or lower notes, but do not guarantee the next note moves in that direction.
- **Velocity:** Each note's MIDI velocity is `48 + 4 × aircraft`, using the climbing count for voice 1 and descending count for voice 2, each capped at 12. The range is 48–96; for example, three climbing aircraft give voice 1 a velocity of 60. Velocity changes with the aircraft snapshot, not continuously during a note. Other MIDI instruments may also use velocity for loudness or timbre.
- **Humidity:** Each note independently chooses a duration of `round((6000 + 90 × humidity) × (0.6 + 0.4 × random))` milliseconds, with humidity clamped to 0–100% and random in [0, 1). Gates last approximately 3.6–15 seconds; at 50% humidity they last 6.3–10.5 seconds.
- **Wind and airborne traffic:** Each voice independently calculates a reference interval of `round(45000 - 250 × wind + 15000 × random - 500 × aircraft)` milliseconds, where wind is clamped to 0–60 km/h, airborne aircraft to 0–20, and random is in [0, 1). After the gate ends, it waits for half the difference between that reference interval and the gate duration. Each aircraft therefore shortens the pause by 0.25 seconds, up to 5 seconds for 20 or more. Pauses range from approximately 2.5–28.2 seconds, depending on wind, aircraft, humidity and random draws. At calm wind, note starts are approximately 24.3–37.5 seconds apart with no counted aircraft and 19.3–32.5 seconds apart with 20 or more. At 60 km/h or above, the corresponding ranges are 16.8–30 and 11.8–25 seconds. The first channel starts immediately; each additional channel starts on an approximately clock-aligned beat after the first channel's gate ends. In continuous mode each beat is randomly selected up to the last beat of the initial `clockBeatsPerNote` cycle, or the first available beat after the gate if it ends later. In `--once` mode they all use the first available beat and may start together.

### MIDI clock

The app sends **Start** (`0xFA`) when playback begins, **Timing Clock** (`0xF8`) continuously at 24 ticks per beat, and **Stop** (`0xFC`) when playback ends. These messages have no MIDI channel and are sent to every selected output. Simulation logs start, stop and tempo rather than each tick. In `--once` mode, the clock runs while the notes play.

With wind in km/h clamped to 0–60, the calculation is:

```text
reference interval (ms) = round(18000 - 180 × wind)
BPM = 60000 × clockBeatsPerNote / (reference interval × clockDivider)
tick interval (ms) = 60000 / (BPM × 24)
```

With the default `clockBeatsPerNote` of 16 and `clockDivider` of 2, this gives approximately **26.7 BPM** when calm and **66.7 BPM** at 60 km/h or higher. The MIDI-CV V2's documented four CLK pulses per beat would correspond to approximately 107–267 pulses per minute at those tempos. The app attempts to pace ticks at the calculated interval, though operating-system scheduling can introduce jitter.

Adjust `clockDivider` (a whole number from 1 to 32) in [config.json](./config.json): 1 removes the division, 2 halves the base tempo, and 4 quarters it. Older configs without this setting default to 2. `clockBeatsPerNote` (also 1–32) scales the base tempo: 8 halves it and 32 doubles it relative to 16. Despite the setting's name, randomized note spacing does not contain a fixed number of clock beats. After the initial delays, the notes and clock follow independent schedules and are not phase-synchronized.

Edit [config.json](./config.json) before starting: `airport` (a code in [airports.json](./airports.json)), `centerNote` (provided config: `C3`), `maxNote` (provided config: `C6`; defaults to `C4` if omitted), a non-empty `scale` array of Tonal scale names (for example `["major pentatonic", "dorian", "minor pentatonic"]`), distinct MIDI `channels` (1–16), and `pollMinutes` (4–1440). A single scale keeps the same scale throughout; existing configurations with a single scale string are also supported. C4 is MIDI note 60. `maxNote` must leave at least four notes of each scale available to each voice so the app can avoid its recent notes. Lower notes may sound different or fall outside the useful range of your synth; start with low volume. `userAgent` identifies the app to NWS; consider adding a contact URL or email in that string as recommended by [NWS](https://www.weather.gov/documentation/services-web-api).

The app uses weather measurements only in the expected NWS units and requires a valid aircraft response containing a timestamp and aircraft array. An unavailable initial response from either service or an invalid aircraft response stops startup with an error. This app is for music, not aviation, weather, medical or safety decisions.

## Tests

```sh
npm test
```
