import { afterEach, expect, it, vi } from 'vitest';
import { runPdfFlow } from '../pdfFlow';

function fixture() {
  vi.useFakeTimers();
  const post = vi.fn();
  vi.stubGlobal('fetch', post);
  const controller = new AbortController();
  const options = {
    token: 'a'.repeat(64),
    file: new File(['fixture'], 'team.pdf'),
    signal: controller.signal,
    update: vi.fn(),
    retrying: vi.fn(),
  };
  return { post, controller, options };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('respects the server delay and reconciles before retrying a busy transfer', async () => {
  const { post, options } = fixture();
  post
    .mockResolvedValueOnce(Response.json({ status: 'paid' }))
    .mockResolvedValueOnce(
      Response.json({ error: 'busy' }, { status: 429, headers: { 'Retry-After': '15' } }),
    )
    .mockResolvedValueOnce(Response.json({ status: 'stored' }))
    .mockResolvedValueOnce(Response.json({ status: 'complete' }));
  const run = runPdfFlow(options);
  await vi.advanceTimersByTimeAsync(14999);
  expect(post).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  await run;
  expect(post.mock.calls.map(([path]) => path)).toEqual([
    '/register/payment/status',
    '/api/pdf/upload',
    '/register/payment/status',
    '/api/pdf/finish',
  ]);
});

it('stops immediately on server validation failure', async () => {
  const { post, options } = fixture();
  post
    .mockResolvedValueOnce(Response.json({ status: 'paid' }))
    .mockResolvedValueOnce(Response.json({ error: 'Invalid PDF' }, { status: 400 }));
  await expect(runPdfFlow(options)).rejects.toThrow('Invalid PDF');
  expect(post).toHaveBeenCalledTimes(2);
});

it('cancels pending polling when checkout unmounts', async () => {
  const { post, controller, options } = fixture();
  post.mockResolvedValueOnce(Response.json({ status: 'pending' }));
  const run = runPdfFlow(options);
  await vi.advanceTimersByTimeAsync(100);
  controller.abort();
  await expect(run).rejects.toMatchObject({ name: 'AbortError' });
  await vi.advanceTimersByTimeAsync(5000);
  expect(post).toHaveBeenCalledTimes(1);
});

it('uploads once after verification and finalizes without further user input',async()=>{
  const {post,options}=fixture();
  for(const status of ['paid','stored','complete']) post.mockResolvedValueOnce(Response.json({status}));
  await runPdfFlow(options);
  expect(post.mock.calls.map(([url])=>url)).toEqual(['/register/payment/status','/api/pdf/upload','/api/pdf/finish']);
});

it('reconciles a lost upload and a lost completion without repeating either', async () => {
  const {post,options}=fixture();
  post.mockResolvedValueOnce(Response.json({status:'paid'}))
    .mockRejectedValueOnce(new Error('Lost upload'))
    .mockResolvedValueOnce(Response.json({status:'stored'}))
    .mockRejectedValueOnce(new Error('Lost credentials'))
    .mockResolvedValueOnce(Response.json({status:'complete'}));
  const flow=runPdfFlow(options);
  await vi.advanceTimersByTimeAsync(4000);
  await flow;
  expect(post.mock.calls.map(([url])=>url.split('/').pop())).toEqual(['status','upload','status','finish','status']);
});
