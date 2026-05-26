async function test() {
  try {
    const res = await fetch('http://localhost:3001/verify-email?token=test');
    console.log('Status:', res.status);
    console.log('Headers:', Object.fromEntries(res.headers.entries()));
    const text = await res.text();
    console.log('Body snippet:', text.substring(0, 200));
  } catch (err) {
    console.error('Fetch error:', err);
  }
}
test();
