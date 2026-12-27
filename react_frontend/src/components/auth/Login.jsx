import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNavigate, Link } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import AuthLayout from './AuthLayout';
import { Alert, Button, Field, Input, Segmented } from '../ui';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isFaculty, setIsFaculty] = useState(false);
  const [error, setError] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  const { user, login } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (user) navigate(user.role === 'faculty' ? '/faculty' : '/dashboard', { replace: true });
  }, [user, navigate]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    // The backend accepts a username or an email in the same field.
    const res = await login(email, password, isFaculty);
    if (res.success) {
      navigate(isFaculty ? '/faculty' : '/dashboard');
    } else {
      setError(res.error);
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Sign in"
      description="Use the account your institution gave you, or the one you registered."
      footer={<>New here? <Link to="/register" className="font-medium text-accent-700 hover:underline">Create an account</Link></>}
    >
      <Segmented
        ariaLabel="Account type"
        className="mb-6 flex w-full [&>button]:flex-1"
        value={isFaculty ? 'faculty' : 'student'}
        onChange={(v) => setIsFaculty(v === 'faculty')}
        options={[{ value: 'student', label: 'Student' }, { value: 'faculty', label: 'Faculty' }]}
      />

      <form onSubmit={handleLogin} className="space-y-4">
        {error && <Alert icon={AlertCircle}>{error}</Alert>}

        <Field label="Username or email" htmlFor="login-id">
          <Input id="login-id" type="text" required autoFocus autoComplete="username"
            value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>

        <Field label="Password" htmlFor="login-password">
          <Input id="login-password" type="password" required autoComplete="current-password"
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>

        <Button type="submit" size="lg" className="w-full" loading={isLoading}>
          {isLoading ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </AuthLayout>
  );
}
