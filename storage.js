const { createClient } = require('@supabase/supabase-js');

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  throw new Error('Supabase Storage environment variables are required');
}

const supabase = createClient(url, key, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});

const BUCKET = 'smart-apm-uploads';

async function upload(path, buffer, contentType) {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .upload(path, buffer, {
      contentType,
      upsert: false
    });

  if (error) throw error;
  return data.path;
}

async function download(path) {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .download(path);

  if (error) throw error;
  return Buffer.from(await data.arrayBuffer());
}

async function remove(paths) {
  if (!paths || !paths.length) return;

  const { error } = await supabase.storage
    .from(BUCKET)
    .remove(paths);

  if (error) throw error;
}

module.exports = { upload, download, remove };
