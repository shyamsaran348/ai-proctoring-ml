import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNavigate, Link } from 'react-router-dom';
import { AlertCircle, Camera } from 'lucide-react';
import AuthLayout from './AuthLayout';
import { Alert, Button, Checkbox, Field, Input, Segmented } from '../ui';

export default function Register() {
  const [formData, setFormData] = useState({
    username: '', email: '', password: '', confirmPassword: '',
    firstName: '', lastName: '', aadharNumber: '', inviteCode: '',
  });
  const [isFaculty, setIsFaculty] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [photoConsent, setPhotoConsent] = useState(false);
  const [error, setError] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  const fileInputRef = useRef(null);
  const { user, register } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (user) navigate(user.role === 'faculty' ? '/faculty' : '/dashboard', { replace: true });
  }, [user, navigate]);

  const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setPhoto(file);
    const reader = new FileReader();
    reader.onloadend = () => setPhotoPreview(reader.result);
    reader.readAsDataURL(file);
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError(null);

    if (formData.password !== formData.confirmPassword) {
      setError('The two passwords do not match.');
      return;
    }
    if (!isFaculty && !photo) {
      setError('Students need a reference photo. It is used to confirm your identity at the start of each exam.');
      return;
    }
    if (!isFaculty && !photoConsent) {
      setError('Agree to the storage and use of your reference photo to create a student account.');
      return;
    }

    setIsLoading(true);
    const data = new FormData();
    data.append('username', formData.username);
    data.append('email', formData.email);
    data.append('password', formData.password);
    data.append('first_name', formData.firstName);
    data.append('last_name', formData.lastName);
    data.append('role', isFaculty ? 'faculty' : 'student');
    if (!isFaculty) {
      data.append('aadhar_number', formData.aadharNumber);
      data.append('photo', photo);
      data.append('photo_consent', 'true');
    } else {
      data.append('invite_code', formData.inviteCode);
    }

    const res = await register(data, isFaculty);
    if (res.success) {
      navigate(isFaculty ? '/faculty' : '/dashboard');
    } else {
      setError(res.error);
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout
      wide
      title="Create an account"
      description={isFaculty
        ? 'Faculty accounts need the invite code from your administrator.'
        : 'You will need a clear photo of your face. It is checked against your camera before each exam.'}
      footer={<>Already registered? <Link to="/login" className="font-medium text-accent-700 hover:underline">Sign in</Link></>}
    >
      <Segmented
        ariaLabel="Account type"
        className="mb-6 flex w-full [&>button]:flex-1"
        value={isFaculty ? 'faculty' : 'student'}
        onChange={(v) => setIsFaculty(v === 'faculty')}
        options={[{ value: 'student', label: 'Student' }, { value: 'faculty', label: 'Faculty' }]}
      />

      <form onSubmit={handleRegister} className="space-y-4">
        {error && <Alert icon={AlertCircle}><span className="whitespace-pre-wrap">{error}</span></Alert>}

        <div className="grid grid-cols-2 gap-3">
          <Field label="First name" htmlFor="reg-first">
            <Input id="reg-first" name="firstName" required autoComplete="given-name" value={formData.firstName} onChange={handleChange} />
          </Field>
          <Field label="Last name" htmlFor="reg-last">
            <Input id="reg-last" name="lastName" required autoComplete="family-name" value={formData.lastName} onChange={handleChange} />
          </Field>
        </div>

        <Field label={isFaculty ? 'Username' : 'Student ID or username'} htmlFor="reg-username">
          <Input id="reg-username" name="username" required autoComplete="username" value={formData.username} onChange={handleChange} />
        </Field>

        <Field label="Email" htmlFor="reg-email">
          <Input id="reg-email" type="email" name="email" required autoComplete="email"
            placeholder="name@university.edu" value={formData.email} onChange={handleChange} />
        </Field>

        {isFaculty ? (
          <Field label="Faculty invite code" htmlFor="reg-invite">
            <Input id="reg-invite" type="password" name="inviteCode" required autoComplete="off"
              value={formData.inviteCode} onChange={handleChange} />
          </Field>
        ) : (
          <>
            <Field label="Aadhaar or national ID" htmlFor="reg-aadhar">
              <Input id="reg-aadhar" name="aadharNumber" required inputMode="numeric" value={formData.aadharNumber} onChange={handleChange} />
            </Field>

            <Field label="Reference photo" hint="Face the camera, good light, no hat or sunglasses.">
              <div className="flex items-center gap-4 rounded-md border border-stone-200 bg-stone-50 p-3">
                {photoPreview ? (
                  <img src={photoPreview} alt="Your reference photo" className="h-16 w-16 rounded-md object-cover" />
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-md border border-dashed border-stone-300 bg-white text-stone-400">
                    <Camera size={22} aria-hidden="true" />
                  </div>
                )}
                <div className="min-w-0">
                  <Button variant="secondary" size="sm" onClick={() => fileInputRef.current.click()}>
                    {photoPreview ? 'Choose a different photo' : 'Choose photo'}
                  </Button>
                  {photo && <p className="mt-1 truncate text-xs text-stone-500">{photo.name}</p>}
                </div>
                <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handlePhotoChange} />
              </div>
            </Field>

            <Checkbox
              checked={photoConsent}
              onChange={(e) => setPhotoConsent(e.target.checked)}
              label="I agree to the storage and use of this photo"
              description="It is stored on the exam server and compared with my camera at the start of each exam to confirm my identity. Faculty can see it."
            />
          </>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Password" htmlFor="reg-password">
            <Input id="reg-password" type="password" name="password" required autoComplete="new-password" value={formData.password} onChange={handleChange} />
          </Field>
          <Field label="Confirm password" htmlFor="reg-confirm">
            <Input id="reg-confirm" type="password" name="confirmPassword" required autoComplete="new-password" value={formData.confirmPassword} onChange={handleChange} />
          </Field>
        </div>

        <Button type="submit" size="lg" className="w-full" loading={isLoading}>
          {isLoading ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </AuthLayout>
  );
}
