import { DEFAULT_SETTINGS, type Mode, type Stop, type Trip } from '../types';

type Row = [name: string, country: string, lng: number, lat: number, date: string, modeToNext: Mode, music?: string];

const ROWS: Row[] = [
  ['Ho Chi Minh City', 'VN', 106.7009, 10.7769, '2026-02-21', 'flight', 'lib:len-duong'],
  ['Da Nang', 'VN', 108.2208, 16.0678, '2026-02-21', 'car'],
  ['Hoi An', 'VN', 108.3350, 15.8801, '2026-02-23', 'car', 'lib:pho-dem'],
  ['Hue', 'VN', 107.5796, 16.4637, '2026-02-25', 'flight'],
  ['Hanoi', 'VN', 105.8524, 21.0288, '2026-04-29', 'car'],
  ['Sa Pa', 'VN', 103.8440, 22.3364, '2026-04-30', 'car', 'lib:nui-cao'],
  ['Hanoi', 'VN', 105.8524, 21.0288, '2026-05-03', 'flight'],
  ['Phu Quoc', 'VN', 103.9670, 10.2170, '2026-07-11', 'flight', 'lib:bien-xanh'],
  ['Ho Chi Minh City', 'VN', 106.7009, 10.7769, '2026-07-15', 'flight'],
  ['Tokyo', 'JP', 139.7671, 35.6812, '2026-11-12', 'car', 'lib:thanh-pho'],
  ['Fujikawaguchiko', 'JP', 138.7550, 35.4970, '2026-11-15', 'car'],
  ['Kyoto', 'JP', 135.7681, 35.0116, '2026-11-17', 'car', 'lib:a-dong'],
  ['Osaka', 'JP', 135.5023, 34.6937, '2026-11-20', 'flight'],
  ['Ho Chi Minh City', 'VN', 106.7009, 10.7769, '2026-11-22', 'flight', 'lib:hoai-niem'],
];

/** An invented year, so a first visit has something to play. */
export function sampleTrip(): Trip {
  return {
    id: `sample-${Date.now().toString(36)}`,
    title: 'A year on the move',
    year: 2026,
    stops: ROWS.map(([name, country, lng, lat, date, modeToNext, music], i): Stop => ({
      id: `sample-${i + 1}`, name, country, lng, lat, date, modeToNext, ...(music && { music }),
    })),
    settings: { ...DEFAULT_SETTINGS },
    updatedAt: Date.now(),
  };
}
