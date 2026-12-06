export async function executeImport(client,sql) {
  // The trusted one-off SQL makes all persistent writes in one atomic INSERT.
  // executeMultiple sends the whole script through a single connection, including
  // its temporary tables/triggers. Results contain counts, never credentials.
  await client.executeMultiple(sql);
  const {rows}=await client.execute('SELECT count(*) AS total FROM songs WHERE deleted_at IS NULL');
  return Number(rows[0].total);
}
