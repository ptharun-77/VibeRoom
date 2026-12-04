import { loadEnv } from 'vite';
import { createClient } from '@supabase/supabase-js';

const env = loadEnv('development', process.cwd(), '');
const supabaseUrl = env.VITE_SUPABASE_URL;
const supabaseKey = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing Supabase credentials in .env.local');
  process.exit(1);
}

const client = createClient(supabaseUrl, supabaseKey);

const targetTables = [
  'profiles',
  'rooms',
  'room_members',
  'tracks',
  'room_queue',
  'votes',
  'messages',
  'favorites',
  'playback_state',
];

async function auditDatabase() {
  console.log('=== 1. AUDITING POSTGREST OPENAPI SCHEMA ===');
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/`, {
      headers: {
        'apikey': supabaseKey,
        'Authorization': `Bearer ${supabaseKey}`,
      },
    });

    if (res.ok) {
      const openApi = await res.json();
      const definitions = openApi.definitions ? Object.keys(openApi.definitions) : [];
      const paths = openApi.paths ? Object.keys(openApi.paths) : [];
      console.log('Total exposed definitions in OpenAPI:', definitions.length);
      if (definitions.length > 0) {
        console.log('Exposed tables/views:', definitions);
      } else {
        console.log('No definitions found in OpenAPI spec.');
      }
      console.log('Total paths in OpenAPI:', paths.length);
      if (paths.length > 0) {
        console.log('API Paths:', paths);
      }
    } else {
      console.log('OpenAPI fetch status:', res.status, await res.text());
    }
  } catch (err) {
    console.error('Error fetching OpenAPI spec:', err.message);
  }

  console.log('\n=== 2. PROBING TARGET TABLES INDIVIDUALLY ===');
  const tableStatus = {};
  for (const table of targetTables) {
    try {
      const { data, error, status } = await client.from(table).select('*').limit(1);
      if (error) {
        if (error.code === 'PGRST205' || error.message.includes('does not exist') || status === 404) {
          tableStatus[table] = { exists: false, reason: 'TABLE_DOES_NOT_EXIST', details: error.message };
        } else if (error.code === '42501' || error.message.includes('permission denied')) {
          tableStatus[table] = { exists: true, reason: 'RLS_PERMISSION_DENIED', details: error.message };
        } else {
          tableStatus[table] = { exists: false, reason: error.code, details: error.message };
        }
      } else {
        tableStatus[table] = { exists: true, reason: 'ACCESSIBLE', rowCount: data.length };
      }
    } catch (err) {
      tableStatus[table] = { exists: false, reason: 'EXCEPTION', details: err.message };
    }
  }

  for (const [table, info] of Object.entries(tableStatus)) {
    console.log(`- ${table.padEnd(16)}: ${info.exists ? 'EXISTS' : 'MISSING'} (${info.reason}) - ${info.details || 'OK'}`);
  }
}

auditDatabase();

