import React, { useState, useEffect, useRef } from 'react';
import { Trash2, BookOpen, X, QrCode, Download, Printer, Copy, FileText, UploadCloud } from 'lucide-react';
import { useAuth } from '../../../../context/AuthContext';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../../../config/firebase';
import { storage } from '../../../../config/storage';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { ReorderArrows } from '../../../common/ReorderArrows';
import { RichTextEditor } from '../../../common/RichTextEditor';
import { PriceInput } from '../../../common/PriceInput';
import { formatOfferPrice } from '../../../../utils/price';
import { getBookPurchaseFlags, formatFileSize } from '../../../../utils/book';
import { slugify } from '../../../../utils/slug';
import { generateBrandedQRCode, downloadQRCode } from '../../../../utils/qrCode';
import { sanitizeForFirestore, firestoreErrorMessage } from '../../../../utils/firestoreSafe';

const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/jpg'];
// Firebase Storage itself has no such limit — this is about the buyer, who has
// to download whatever is put here, and about the upload surviving a phone
// connection.
const MAX_PDF_BYTES = 50 * 1024 * 1024;

const EMPTY_BOOK = {
  title: '',
  author: '',
  tagline: '',
  format: 'Ebook',
  price: '',
  buyNowEnabled: true,
  amazonEnabled: false,
  customEnabled: false,
  customLabel: '',
  customLink: '',
  link: '',
  // The PDF sold through Buy Now: a Storage PATH, never a URL. See
  // utils/book.js#getBookFile and storage.rules for why that distinction is
  // the entire security model here.
  filePath: null,
  fileName: null,
  fileSize: 0,
  coverUrl: null,
  backCoverUrl: null,
  overview: '',
  active: true,
};

function ToggleRow({ title, sub, checked, onChange }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', background: 'rgba(0,0,0,0.02)', borderRadius: 8 }}>
      <div>
        <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)' }}>{title}</div>
        <div style={{ fontSize: '0.72rem', color: 'var(--mu)', marginTop: 2 }}>{sub}</div>
      </div>
      <div
        onClick={onChange}
        style={{ width: 40, height: 22, borderRadius: 12, cursor: 'pointer', transition: 'background 0.2s', position: 'relative', flexShrink: 0, background: checked ? 'var(--teal)' : 'rgba(0,0,0,0.15)' }}
      >
        <div style={{ position: 'absolute', top: 3, left: checked ? 21 : 3, width: 16, height: 16, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 4px rgba(0,0,0,0.2)' }} />
      </div>
    </div>
  );
}

function BookCoverThumb({ coverUrl, size = 64 }) {
  return (
    <div
      style={{
        width: size,
        aspectRatio: '2/3',
        borderRadius: 6,
        overflow: 'hidden',
        flexShrink: 0,
        background: coverUrl ? '#fff' : 'linear-gradient(135deg, var(--gd), var(--gb))',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: '0 2px 10px rgba(0,0,0,0.16)',
      }}
    >
      {coverUrl ? (
        <img src={coverUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        <BookOpen size={size * 0.34} color="#fff" opacity={0.85} />
      )}
    </div>
  );
}

function BookModal({ book, onSave, onClose, onDelete, notify }) {
  const { currentUser, currency } = useAuth();
  const isNew = !book;
  const [form, setForm] = useState(() => {
    if (!book) return EMPTY_BOOK;
    const { buyNow, amazon, custom } = getBookPurchaseFlags(book);
    // Layered over EMPTY_BOOK so a partially-populated record still opens with
    // every input controlled and no undefined in the payload Firestore
    // receives — an undefined field rejects the entire write.
    // The text fields are additionally forced to strings: a record carrying a
    // null in any of them (older builds wrote nulls for "unset") would kill the
    // submit handler on .trim(), so Save silently did nothing at all.
    return {
      ...EMPTY_BOOK,
      ...book,
      title: String(book.title ?? ''),
      price: String(book.price ?? ''),
      link: String(book.link ?? ''),
      customLabel: String(book.customLabel ?? ''),
      customLink: String(book.customLink ?? ''),
      buyNowEnabled: buyNow,
      amazonEnabled: amazon,
      customEnabled: custom,
    };
  });
  const [pdfFile, setPdfFile] = useState(null);
  const [pdfDragging, setPdfDragging] = useState(false);
  const [coverFile, setCoverFile] = useState(null);
  const [coverPreview, setCoverPreview] = useState(book?.coverUrl || null);
  const [backCoverFile, setBackCoverFile] = useState(null);
  const [backCoverPreview, setBackCoverPreview] = useState(book?.backCoverUrl || null);
  const [dragging, setDragging] = useState(false);
  const [backDragging, setBackDragging] = useState(false);
  const [uploading, setUploading] = useState(false);

  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const handleFile = (file) => {
    if (!file || !ACCEPTED_TYPES.includes(file.type)) {
      notify && notify('Please upload a PNG or JPEG image.', 'warn');
      return;
    }
    setCoverFile(file);
    setCoverPreview(URL.createObjectURL(file));
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  const removeCover = (e) => {
    e.stopPropagation();
    setCoverFile(null);
    setCoverPreview(null);
    set('coverUrl', null);
  };

  const handleBackFile = (file) => {
    if (!file || !ACCEPTED_TYPES.includes(file.type)) {
      notify && notify('Please upload a PNG or JPEG image.', 'warn');
      return;
    }
    setBackCoverFile(file);
    setBackCoverPreview(URL.createObjectURL(file));
  };

  const handleBackDrop = (e) => {
    e.preventDefault();
    setBackDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleBackFile(file);
  };

  const removeBackCover = (e) => {
    e.stopPropagation();
    setBackCoverFile(null);
    setBackCoverPreview(null);
    set('backCoverUrl', null);
  };

  const handlePdfFile = (file) => {
    if (!file) return;
    // Checked on the extension too: some browsers hand over an empty or
    // generic type for a file dragged out of certain folders, and rejecting a
    // genuine PDF over that is worse than accepting one mislabelled.
    const looksLikePdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
    if (!looksLikePdf) {
      notify && notify('Please upload a PDF file.', 'warn');
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      notify && notify(`That PDF is ${formatFileSize(file.size)} — the limit is 50 MB.`, 'warn');
      return;
    }
    setPdfFile(file);
    set('fileName', file.name);
    set('fileSize', file.size);
  };

  const handlePdfDrop = (e) => {
    e.preventDefault();
    setPdfDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handlePdfFile(file);
  };

  const removePdf = (e) => {
    e.stopPropagation();
    setPdfFile(null);
    set('filePath', null);
    set('fileName', null);
    set('fileSize', 0);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const title = String(form.title ?? '').trim();
    const price = String(form.price ?? '').trim();
    if (!title || !price) return;
    if (!form.buyNowEnabled && !form.amazonEnabled && !form.customEnabled) {
      notify && notify('Enable at least one purchase option — Buy Now, Buy on Amazon or your own button.', 'warn');
      return;
    }
    if (form.buyNowEnabled && !pdfFile && !form.filePath) {
      notify && notify('Please upload the book\'s PDF — it\'s what buyers download after purchase.', 'warn');
      return;
    }
    if (form.amazonEnabled && !String(form.link ?? '').trim()) {
      notify && notify('Please add a retailer link for Buy on Amazon.', 'warn');
      return;
    }
    if (form.customEnabled && (!String(form.customLabel ?? '').trim() || !String(form.customLink ?? '').trim())) {
      notify && notify('Please add both a button label and a link for your custom button.', 'warn');
      return;
    }
    setUploading(true);
    try {
      let filePath = form.filePath || null;
      if (pdfFile && currentUser) {
        // Deliberately no getDownloadURL() call: reads on bookfiles/** are
        // denied to every client, so it would fail — and a URL is exactly what
        // must never end up on this record. The path alone is stored, and
        // getBookDownload signs it for verified buyers.
        const path = `bookfiles/${currentUser.uid}/${Date.now()}-${pdfFile.name}`;
        await uploadBytes(ref(storage, path), pdfFile, { contentType: 'application/pdf' });
        filePath = path;
      }
      let coverUrl = form.coverUrl || null;
      if (coverFile && currentUser) {
        const storageRef = ref(storage, `books/${currentUser.uid}/${Date.now()}-${coverFile.name}`);
        await uploadBytes(storageRef, coverFile);
        coverUrl = await getDownloadURL(storageRef);
      }
      let backCoverUrl = form.backCoverUrl || null;
      if (backCoverFile && currentUser) {
        const backStorageRef = ref(storage, `books/${currentUser.uid}/${Date.now()}-back-${backCoverFile.name}`);
        await uploadBytes(backStorageRef, backCoverFile);
        backCoverUrl = await getDownloadURL(backStorageRef);
      }
      // deliveryLink is dropped rather than carried forward: books are
      // delivered as a PDF hosted here now, and leaving the old external link
      // on a re-saved record would keep a second, ungated copy in circulation.
      const { deliveryLink: _retiredExternalLink, ...rest } = form;
      onSave({ ...rest, title, price, filePath, coverUrl, backCoverUrl });
    } catch (err) {
      console.error('Failed to upload book files:', err);
      notify && notify('Failed to upload. Please check your connection and try again.', 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'clamp(10px, 3vw, 20px)' }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 560, boxShadow: '0 24px 60px rgba(0,0,0,0.18)', overflow: 'hidden', maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ padding: 'clamp(16px, 4vw, 24px) clamp(18px, 5vw, 28px)', borderBottom: '1px solid rgba(0,0,0,0.07)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, position: 'sticky', top: 0, background: '#fff', zIndex: 1 }}>
          <div>
            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--gd)' }}>{isNew ? '+ Add Book' : 'Edit Book'}</div>
            <div style={{ fontSize: '0.8rem', color: 'var(--mu)', marginTop: 2 }}>
              {isNew ? 'List a book you\'ve published for sale.' : 'Update your book details.'}
            </div>
          </div>
          <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,0.05)', cursor: 'pointer', fontSize: '1.2rem', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--sl)', fontWeight: 700 }}>×</button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: 'clamp(18px, 5vw, 28px)' }}>
          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 8 }}>
              Cover Image <span style={{ color: 'var(--mu)', fontWeight: 400 }}>(PNG or JPG, optional)</span>
            </label>
            <div
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              onClick={() => document.getElementById('book-cover-input').click()}
              style={{
                display: 'flex', alignItems: 'center', gap: 16, padding: 16,
                border: `2px dashed ${dragging ? 'var(--teal)' : 'rgba(0,0,0,0.12)'}`,
                borderRadius: 12, cursor: 'pointer', transition: 'all 0.2s',
                background: dragging ? 'rgba(26,184,160,0.04)' : 'rgba(0,0,0,0.01)',
              }}
            >
              <input
                id="book-cover-input"
                type="file"
                accept="image/png,image/jpeg"
                style={{ display: 'none' }}
                onChange={(e) => handleFile(e.target.files[0])}
              />
              <div style={{ position: 'relative' }}>
                <BookCoverThumb coverUrl={coverPreview} />
                {coverPreview && (
                  <button
                    type="button"
                    onClick={removeCover}
                    style={{ position: 'absolute', top: -8, right: -8, width: 22, height: 22, borderRadius: '50%', background: '#fff', border: '1px solid rgba(0,0,0,0.12)', boxShadow: '0 2px 6px rgba(0,0,0,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                  >
                    <X size={12} color="var(--sl)" />
                  </button>
                )}
              </div>
              <div>
                <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)' }}>
                  {coverPreview ? 'Change cover image' : 'Upload cover image'}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 4 }}>
                  Drag & drop or click to browse · portrait 2:3 looks best
                </div>
              </div>
            </div>
          </div>

          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 8 }}>
              Back Cover Image <span style={{ color: 'var(--mu)', fontWeight: 400 }}>(PNG or JPG, optional)</span>
            </label>
            <div
              onDragOver={(e) => { e.preventDefault(); setBackDragging(true); }}
              onDragLeave={() => setBackDragging(false)}
              onDrop={handleBackDrop}
              onClick={() => document.getElementById('book-back-cover-input').click()}
              style={{
                display: 'flex', alignItems: 'center', gap: 16, padding: 16,
                border: `2px dashed ${backDragging ? 'var(--teal)' : 'rgba(0,0,0,0.12)'}`,
                borderRadius: 12, cursor: 'pointer', transition: 'all 0.2s',
                background: backDragging ? 'rgba(26,184,160,0.04)' : 'rgba(0,0,0,0.01)',
              }}
            >
              <input
                id="book-back-cover-input"
                type="file"
                accept="image/png,image/jpeg"
                style={{ display: 'none' }}
                onChange={(e) => handleBackFile(e.target.files[0])}
              />
              <div style={{ position: 'relative' }}>
                <BookCoverThumb coverUrl={backCoverPreview} />
                {backCoverPreview && (
                  <button
                    type="button"
                    onClick={removeBackCover}
                    style={{ position: 'absolute', top: -8, right: -8, width: 22, height: 22, borderRadius: '50%', background: '#fff', border: '1px solid rgba(0,0,0,0.12)', boxShadow: '0 2px 6px rgba(0,0,0,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                  >
                    <X size={12} color="var(--sl)" />
                  </button>
                )}
              </div>
              <div>
                <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)' }}>
                  {backCoverPreview ? 'Change back cover image' : 'Upload back cover image'}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 4 }}>
                  Shown alongside the front cover on the book's detail page
                </div>
              </div>
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Book Title <span style={{ color: '#e84444' }}>*</span></label>
            <input className="input" type="text" value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. The Founder's Playbook" required style={{ width: '100%' }} />
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>
              Author <span style={{ color: 'var(--mu)', fontWeight: 400 }}>(only if different from you)</span>
            </label>
            <input className="input" type="text" value={form.author} onChange={(e) => set('author', e.target.value)} placeholder="Leave blank to use your profile name" style={{ width: '100%' }} />
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Tagline</label>
            <input className="input" type="text" value={form.tagline} onChange={(e) => set('tagline', e.target.value)} placeholder="One-line description of the book" style={{ width: '100%' }} />
            <div style={{ fontSize: '0.72rem', color: 'var(--mu)', marginTop: 6 }}>Shown on your profile's book card</div>
          </div>

          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>
              Overview <span style={{ color: 'var(--mu)', fontWeight: 400 }}>(optional)</span>
            </label>
            <RichTextEditor
              value={form.overview}
              onChange={(v) => set('overview', v)}
              placeholder="A detailed description shown on the book's own detail page..."
              minHeight={130}
            />
            <div style={{ fontSize: '0.72rem', color: 'var(--mu)', marginTop: 6 }}>
              Shown on the book's dedicated detail page, opened when clicking the cover on your profile
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Price <span style={{ color: '#e84444' }}>*</span></label>
            <PriceInput currency={currency} value={form.price} onChange={(v) => set('price', v)} placeholder="e.g. 24" required />
          </div>

          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 8 }}>
              Purchase Options <span style={{ color: 'var(--mu)', fontWeight: 400 }}>(enable at least one)</span>
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <ToggleRow
                title="Buy Now"
                sub="Checkout on mindGigs — the PDF downloads here"
                checked={form.buyNowEnabled}
                onChange={() => set('buyNowEnabled', !form.buyNowEnabled)}
              />
              {form.buyNowEnabled && (
                <div style={{ paddingLeft: 4 }}>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>
                    Book PDF <span style={{ color: '#e84444' }}>*</span>
                  </label>
                  <div
                    onDragOver={(e) => { e.preventDefault(); setPdfDragging(true); }}
                    onDragLeave={() => setPdfDragging(false)}
                    onDrop={handlePdfDrop}
                    onClick={() => document.getElementById('book-pdf-input').click()}
                    style={{
                      border: `2px dashed ${pdfDragging ? 'var(--teal)' : 'rgba(0,0,0,0.12)'}`,
                      borderRadius: 12, padding: '22px 18px', textAlign: 'center', cursor: 'pointer',
                      background: pdfDragging ? 'rgba(26,184,160,0.04)' : 'rgba(0,0,0,0.01)',
                      transition: 'all 0.2s', position: 'relative',
                    }}
                  >
                    <input
                      id="book-pdf-input"
                      type="file"
                      accept="application/pdf,.pdf"
                      style={{ display: 'none' }}
                      onChange={(e) => handlePdfFile(e.target.files[0])}
                    />
                    {form.fileName ? (
                      <>
                        <button
                          type="button"
                          onClick={removePdf}
                          title="Remove PDF"
                          style={{ position: 'absolute', top: 8, right: 8, width: 22, height: 22, borderRadius: '50%', background: '#fff', border: '1px solid rgba(0,0,0,0.12)', boxShadow: '0 2px 6px rgba(0,0,0,0.16)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                        >
                          <X size={12} color="var(--sl)" />
                        </button>
                        <FileText size={26} color="var(--teal)" style={{ marginBottom: 6 }} />
                        <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--teal)', wordBreak: 'break-word' }}>{form.fileName}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 4 }}>
                          {formatFileSize(form.fileSize) ? `${formatFileSize(form.fileSize)} · ` : ''}
                          {pdfFile ? 'Uploads when you save' : 'Stored on mindGigs'} · click to replace
                        </div>
                      </>
                    ) : (
                      <>
                        <UploadCloud size={28} color="var(--mu)" style={{ marginBottom: 6 }} />
                        <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)' }}>Drag & drop or click to upload</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 4 }}>PDF only · up to 50 MB</div>
                      </>
                    )}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--mu)', marginTop: 6 }}>
                    Buyers download this straight from mindGigs after paying. It's never shared publicly —
                    the file stays private and each download link is issued only to someone who bought the book.
                  </div>
                </div>
              )}

              <ToggleRow
                title="Buy on Amazon"
                sub="Sends buyers to an external retailer link"
                checked={form.amazonEnabled}
                onChange={() => set('amazonEnabled', !form.amazonEnabled)}
              />
              {form.amazonEnabled && (
                <div style={{ paddingLeft: 4 }}>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Retailer Link <span style={{ color: '#e84444' }}>*</span></label>
                  <input className="input" type="url" value={form.link} onChange={(e) => set('link', e.target.value)} placeholder="https://amazon/..." required style={{ width: '100%' }} />
                </div>
              )}

              <ToggleRow
                title="Custom Button"
                sub="Your own button — any store or link you choose"
                checked={form.customEnabled}
                onChange={() => set('customEnabled', !form.customEnabled)}
              />
              {form.customEnabled && (
                <div style={{ paddingLeft: 4 }}>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--gd)', marginBottom: 6 }}>Button Label <span style={{ color: '#e84444' }}>*</span></label>
                  <input
                    className="input"
                    type="text"
                    value={form.customLabel}
                    onChange={(e) => set('customLabel', e.target.value)}
                    placeholder="e.g. Buy on Barnes & Noble"
                    maxLength={40}
                    required
                    style={{ width: '100%' }}
                  />
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--gd)', marginTop: 12, marginBottom: 6 }}>Button Link <span style={{ color: '#e84444' }}>*</span></label>
                  <input className="input" type="url" value={form.customLink} onChange={(e) => set('customLink', e.target.value)} placeholder="https://..." required style={{ width: '100%' }} />
                  <div style={{ fontSize: '0.72rem', color: 'var(--mu)', marginTop: 6 }}>
                    Opens in a new tab — use it for your own store, a publisher page, or any other retailer.
                  </div>
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28, padding: '14px 16px', background: 'rgba(0,0,0,0.02)', borderRadius: 10 }}>
            <div>
              <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--gd)' }}>Listed for Sale</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginTop: 2 }}>Visible on your public profile</div>
            </div>
            <div onClick={() => set('active', !form.active)} style={{ width: 44, height: 24, borderRadius: 12, cursor: 'pointer', transition: 'background 0.2s', position: 'relative', background: form.active ? 'var(--teal)' : 'rgba(0,0,0,0.15)' }}>
              <div style={{ position: 'absolute', top: 3, left: form.active ? 23 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 4px rgba(0,0,0,0.2)' }} />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 12 }}>
            <button type="button" onClick={onClose} className="btn btn-gh" style={{ flex: 1 }}>Cancel</button>
            <button type="submit" className="btn btn-gr" style={{ flex: 2 }} disabled={uploading}>
              {uploading ? 'Uploading...' : isNew ? 'Add Book' : 'Save Changes'}
            </button>
          </div>

          {!isNew && onDelete && (
            <>
              <div style={{ height: 1, background: 'rgba(0,0,0,0.06)', margin: '20px 0 16px' }} />
              <button
                type="button"
                onClick={onDelete}
                style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid rgba(232,68,68,0.25)', background: 'rgba(232,68,68,0.06)', color: '#e84444', fontWeight: 700, cursor: 'pointer', fontSize: '0.85rem', transition: 'background 0.15s', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                onMouseOver={(e) => (e.currentTarget.style.background = 'rgba(232,68,68,0.14)')}
                onMouseOut={(e) => (e.currentTarget.style.background = 'rgba(232,68,68,0.06)')}
              >
                <Trash2 size={14} /> Remove Book
              </button>
            </>
          )}
        </form>
      </div>
    </div>
  );
}

// The book's own QR code — scanning it opens that book's detail page, not the
// profile, so a code printed on a back cover or a flyer lands the reader on the
// buy buttons directly.
function BookQRModal({ book, url, notify, onClose }) {
  const [qrDataUrl, setQrDataUrl] = useState(null);
  const [failed, setFailed] = useState(false);

  // 640px so the downloaded PNG still prints crisply at business-card size —
  // the modal scales it down with CSS rather than generating a screen-sized
  // code the printer then has to upscale.
  useEffect(() => {
    let cancelled = false;
    setQrDataUrl(null);
    setFailed(false);
    generateBrandedQRCode(url, 640).then((dataUrl) => {
      if (cancelled) return;
      if (dataUrl) setQrDataUrl(dataUrl);
      else setFailed(true);
    });
    return () => { cancelled = true; };
  }, [url]);

  const fileName = `mindgigs-${slugify(book.title) || 'book'}-qr.png`;

  // Popup blockers return null from window.open(), which the naive version
  // dereferenced straight into a TypeError — surface it as a warning instead.
  const handlePrint = () => {
    if (!qrDataUrl) return;
    const w = window.open('', '_blank');
    if (!w) {
      notify && notify('Your browser blocked the print window — allow popups for mindgigs.com and try again.', 'warn');
      return;
    }
    w.document.write(`
      <html>
      <head><title>mindGigs QR — ${book.title}</title></head>
      <body style="display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#fff;">
        <div style="text-align:center;">
          <img src="${qrDataUrl}" style="width:300px;height:300px;" />
          <p style="font-family:sans-serif;font-size:15px;font-weight:700;color:#0F172A;margin:16px 0 4px;">
            ${book.title}
          </p>
          <p style="font-family:sans-serif;font-size:13px;color:#64748B;margin:0;">
            ${url.replace(/^https:\/\//, '')}
          </p>
        </div>
      </body></html>
    `);
    w.document.close();
    // Wait for the image to decode — printing immediately can produce a blank
    // sheet, since the data URL hasn't painted in the new window yet.
    const img = w.document.querySelector('img');
    if (img && !img.complete) {
      img.onload = () => w.print();
      img.onerror = () => w.print();
    } else {
      w.print();
    }
  };

  const copyLink = () => {
    navigator.clipboard.writeText(url);
    notify && notify('Book link copied!');
  };

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'clamp(10px, 3vw, 20px)' }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 420, boxShadow: '0 24px 60px rgba(0,0,0,0.18)', overflow: 'hidden', maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ padding: 'clamp(16px, 4vw, 22px) clamp(18px, 5vw, 26px)', borderBottom: '1px solid rgba(0,0,0,0.07)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--gd)' }}>Book QR Code</div>
            <div style={{ fontSize: '0.8rem', color: 'var(--mu)', marginTop: 2 }}>Scanning it opens {book.title}</div>
          </div>
          <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,0.05)', cursor: 'pointer', fontSize: '1.2rem', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--sl)', fontWeight: 700, flexShrink: 0 }}>×</button>
        </div>

        <div style={{ padding: 'clamp(18px, 5vw, 26px)', textAlign: 'center' }}>
          <div style={{
            width: 220, height: 220, margin: '0 auto 16px',
            borderRadius: 12, background: '#fff', border: '1px solid rgba(0,0,0,0.08)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 8,
          }}>
            {qrDataUrl ? (
              <img src={qrDataUrl} alt={`QR code for ${book.title}`} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            ) : (
              <div style={{ fontSize: '0.82rem', color: 'var(--mu)' }}>
                {failed ? 'QR code unavailable.' : 'Generating…'}
              </div>
            )}
          </div>

          <div
            onClick={copyLink}
            title="Copy link"
            style={{ fontSize: '0.78rem', color: 'var(--mu)', wordBreak: 'break-all', marginBottom: 18, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, justifyContent: 'center' }}
          >
            <Copy size={12} /> {url.replace(/^https:\/\//, '')}
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              className="btn btn-gh btn-sm"
              style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              disabled={!qrDataUrl}
              onClick={() => downloadQRCode(qrDataUrl, fileName)}
            >
              <Download size={14} /> Download PNG
            </button>
            <button
              className="btn btn-gh btn-sm"
              style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              disabled={!qrDataUrl}
              onClick={handlePrint}
            >
              <Printer size={14} /> Print
            </button>
          </div>

          <div style={{ fontSize: '0.72rem', color: 'var(--mu)', marginTop: 16, lineHeight: 1.5 }}>
            Print it on the back cover, a bookmark or a flyer — readers scan straight through to this book's page.
          </div>
        </div>
      </div>
    </div>
  );
}

export function Books({ user, expertData, notify }) {
  const { currentUser, refreshUserData } = useAuth();

  // Position-derived rather than random: a profile refresh landing while the
  // edit modal is open must rebuild the list with the SAME ids, or the open
  // modal's id matches nothing on save and the edit vanishes silently.
  const buildInitial = (list) => (list || []).map((b, i) => ({ ...b, id: b.id || `book-${i}`, active: b.active ?? true }));

  const [books, setBooks] = useState(() => buildInitial(user?.booksList || expertData?.booksList));
  const [showCreate, setShowCreate] = useState(false);
  const [editBook, setEditBook] = useState(null);
  const [qrBook, setQrBook] = useState(null);

  // The QR encodes the same public URL the Share button on the detail page
  // copies. Without a claimed username there is no such URL yet, so the button
  // sends the expert to claim one instead of printing a code that 404s.
  const handle = user?.handle || expertData?.handle || '';
  const bookUrl = (book) => {
    const slug = slugify(book?.title);
    return handle && slug ? `https://mindgigs.com/${handle}/${slug}` : null;
  };

  const openQR = (book) => {
    if (!bookUrl(book)) {
      notify && notify('Claim your username in Settings first — the QR code points at your public book page.', 'warn');
      return;
    }
    setQrBook(book);
  };

  useEffect(() => {
    setBooks(buildInitial(user?.booksList || expertData?.booksList));
  }, [user, expertData]);

  // Returns whether the write landed — callers must await it before claiming
  // success, or a failed save still reports "Book added successfully!" and is
  // contradicted a moment later by the error toast.
  const saveToFirestore = async (updated) => {
    if (!currentUser) return true;
    // Sanitized because one undefined anywhere in the array makes the SDK
    // reject the whole write client-side, which surfaces as a save that fails
    // for no visible reason.
    const booksList = sanitizeForFirestore(updated.map(({ id, ...rest }) => rest));
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), { booksList });
      refreshUserData(); // fire-and-forget resync; not part of the save result
      return true;
    } catch (err) {
      console.error('Failed to save books to Firestore:', err);
      notify && notify(firestoreErrorMessage(err), 'error');
      return false;
    }
  };

  const handleCreate = async (form) => {
    const previous = books;
    const newBook = { ...form, id: Date.now().toString(36) };
    const updated = [newBook, ...books];
    setBooks(updated);
    setShowCreate(false);
    if (await saveToFirestore(updated)) notify && notify('Book added successfully!');
    else setBooks(previous);
  };

  const handleEdit = async (form) => {
    const previous = books;
    const updated = books.map((b) => (b.id === editBook.id ? { ...form, id: b.id } : b));
    setBooks(updated);
    setEditBook(null);
    if (await saveToFirestore(updated)) notify && notify('Book updated!');
    else setBooks(previous);
  };

  const handleDelete = async () => {
    const previous = books;
    const updated = books.filter((b) => b.id !== editBook.id);
    setBooks(updated);
    setEditBook(null);
    if (await saveToFirestore(updated)) notify && notify('Book removed.');
    else setBooks(previous);
  };

  const handleMove = async (index, direction) => {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= books.length) return;
    const previous = books;
    const updated = [...books];
    [updated[index], updated[newIndex]] = [updated[newIndex], updated[index]];
    setBooks(updated);
    if (!await saveToFirestore(updated)) setBooks(previous);
  };

  return (
    <>
      {showCreate && <BookModal book={null} onSave={handleCreate} onClose={() => setShowCreate(false)} notify={notify} />}
      {editBook && <BookModal book={editBook} onSave={handleEdit} onClose={() => setEditBook(null)} onDelete={handleDelete} notify={notify} />}
      {qrBook && <BookQRModal book={qrBook} url={bookUrl(qrBook)} notify={notify} onClose={() => setQrBook(null)} />}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 30 }}>
        <div>
          <h2 style={{ fontSize: 24, fontWeight: 600, marginBottom: 4 }}>Books</h2>
          <p style={{ color: 'var(--sl)', fontSize: '0.9rem' }}>Showcase and sell books you've published.</p>
        </div>
        <button className="btn btn-gr" onClick={() => setShowCreate(true)}>+ Add Book</button>
      </div>

      {books.length > 0 ? (
        <div className="grid-3" style={{ gap: 24 }}>
          {books.map((book, i) => (
            <div key={book.id} className="card" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', transition: 'transform 0.2s, box-shadow 0.2s' }}
              onMouseOver={(e) => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 8px 24px rgba(0,0,0,0.1)'; }}
              onMouseOut={(e) => { e.currentTarget.style.transform = 'none'; e.currentTarget.style.boxShadow = ''; }}
            >
              <div style={{ height: 150, background: book.coverUrl ? '#eef1f4' : 'linear-gradient(135deg, rgba(26,184,160,0.07), rgba(84,119,146,0.05))', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                {book.coverUrl ? (
                  <img src={book.coverUrl} alt={book.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <BookOpen size={40} color="var(--teal)" />
                )}
                {!book.active && (
                  <span style={{ position: 'absolute', top: 10, right: 10, fontSize: '0.65rem', background: 'rgba(0,0,0,0.08)', color: 'var(--sl)', padding: '3px 8px', borderRadius: 20, fontWeight: 700 }}>Inactive</span>
                )}
                <span style={{ position: 'absolute', bottom: 10, left: 10, fontSize: '0.65rem', background: 'rgba(0,0,0,0.55)', color: '#fff', padding: '3px 8px', borderRadius: 20, fontWeight: 700 }}>{book.format}</span>
              </div>
              <div style={{ padding: 20, flex: 1, display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                  <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--gd)', lineHeight: 1.4, flex: 1 }}>{book.title}</h3>
                  <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--gb)', marginLeft: 8, whiteSpace: 'nowrap' }}>
                    {formatOfferPrice(book.price, user)}
                  </div>
                </div>
                {book.author && <div style={{ fontSize: '0.75rem', color: 'var(--mu)', marginBottom: 8 }}>by {book.author}</div>}
                {/* Buy Now with no PDF behind it takes money and delivers
                    nothing, and a listing carried over from the delivery-link
                    era is exactly that — so it's called out on the card rather
                    than left to be discovered inside the editor. */}
                {getBookPurchaseFlags(book).buyNow && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, alignSelf: 'flex-start', fontSize: '0.68rem', fontWeight: 700, padding: '3px 9px', borderRadius: 20, marginBottom: 8,
                    background: book.filePath ? 'rgba(26,184,160,0.1)' : 'rgba(232,68,68,0.08)',
                    color: book.filePath ? 'var(--teal)' : '#e84444' }}
                  >
                    <FileText size={11} />
                    {book.filePath ? 'PDF attached' : 'No PDF — add one'}
                  </div>
                )}
                <p style={{ fontSize: '0.8rem', color: 'var(--sl)', marginBottom: 16, lineHeight: 1.5, flex: 1 }}>
                  {book.tagline || 'No tagline provided.'}
                </p>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <ReorderArrows
                    onMoveUp={() => handleMove(i, -1)}
                    onMoveDown={() => handleMove(i, 1)}
                    disableUp={i === 0}
                    disableDown={i === books.length - 1}
                  />
                  <button className="btn btn-sm btn-gh" style={{ flex: 1 }} onClick={() => setEditBook(book)}>✏️ Edit</button>
                  <button
                    className="btn btn-sm btn-gh"
                    title="QR code for this book"
                    aria-label={`QR code for ${book.title}`}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 10px' }}
                    onClick={() => openQR(book)}
                  >
                    <QrCode size={15} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ padding: '100px 20px', textAlign: 'center', color: 'var(--mu)', background: '#fff', borderRadius: 12, border: '2px dashed rgba(0,0,0,0.07)' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 20 }}><BookOpen size={64} color="var(--teal)" /></div>
          <h3 style={{ fontSize: '1.2rem', color: 'var(--gd)', marginBottom: 8 }}>No books yet</h3>
          <p style={{ maxWidth: 320, margin: '0 auto 24px' }}>Add a book you've published to sell it directly from your profile.</p>
          <button className="btn btn-gr" onClick={() => setShowCreate(true)}>+ Add Book</button>
        </div>
      )}
    </>
  );
}
