'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { User } from '@supabase/supabase-js';

import {
  Aperture,
  ArrowLeftRight,
  BookOpen,
  House,
  LayoutGrid,
  ShoppingBag,
  Package,
  Sparkles,
  Trophy,
  UserRound,
  LogOut,
  Shield,
  Newspaper,
  Snowflake,
  Swords,
} from 'lucide-react';

import { createClient } from '@/lib/supabase/client';

type PlayerProfile = {
  username: string | null;
  display_name: string | null;
  role: string | null;
  avatar_url: string | null;
};

const links = [
  { href: '/', label: 'Accueil', icon: House },
  { href: '/collection', label: 'Ma collection', icon: BookOpen },
  { href: '/boosters', label: 'Boosters', icon: Sparkles },
  { href: '/inventaire', label: 'Inventaire', icon: Package },
  { href: '/market', label: 'Marché', icon: ShoppingBag },
  { href: '/trades', label: 'Échanges', icon: ArrowLeftRight },
  { href: '/extensions', label: 'Extensions', icon: LayoutGrid },
  { href: '/classement', label: 'Classement', icon: Trophy },
  {
    href: '/notes-mises-a-jour',
    label: 'Notes de mises à jour',
    icon: Newspaper,
  },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = createClient();
    let active = true;

    async function loadUser() {
      const {
        data: { user: currentUser },
      } = await supabase.auth.getUser();

      if (!active) return;

      setUser(currentUser);

      if (currentUser) {
        const { data } = await supabase
          .from('profiles')
          .select('username, display_name, role, avatar_url')
          .eq('id', currentUser.id)
          .maybeSingle();

        if (!active) return;

        setProfile(data);
      } else {
        setProfile(null);
      }

      setLoading(false);
    }

    loadUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      loadUser();
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function logout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  }

  const displayName =
    profile?.display_name ||
    profile?.username ||
    user?.email ||
    'Joueur';

  const initial = displayName.charAt(0).toUpperCase();
  const isAdmin = profile?.role === 'admin';

  return (
    <aside
      className={`sidebar ${
        pathname === '/login' ? 'sidebar-login-hidden' : ''
      }`}
    >
      <Link href='/' className='brand'>
        <span className='brand-mark'>
          <Aperture size={22} />
        </span>

        <span>
          MMI<span className='brand-light'>Pocket</span>
          <small>PROMO 2026 — 2029</small>
        </span>
      </Link>

      <div className='nav-caption'>JOUER</div>

      <nav>
        {links.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={`nav-link ${
              pathname === href ? 'active' : ''
            }`}
          >
            <Icon size={18} />
            {label}

            {href === '/boosters' && (
              <span className='nav-dot' />
            )}
          </Link>
        ))}

        {isAdmin && (
          <>
            <div className='nav-caption'>COMBAT</div>
            <Link href='/deck' className={`nav-link ${pathname === '/deck' ? 'active' : ''}`}>
              <Swords size={18} />
              Deck
            </Link>
            <Link href='/combat/arena' className={`nav-link ${pathname.startsWith('/combat/arena') ? 'active' : ''}`}>
              <Swords size={18} />
              Arène
            </Link>
          </>
        )}

        <div className='nav-caption'>NOËL 2026</div>

        <Link
          href='/christmas/quetes'
          className={`nav-link ${
            pathname === '/christmas/quetes' ? 'active' : ''
          }`}
        >
          <Sparkles size={18} />
          Quêtes de Noël
        </Link>

        <Link
          href='/christmas/classement'
          className={`nav-link ${
            pathname === '/christmas/classement' ? 'active' : ''
          }`}
        >
          <Snowflake size={18} />
          Classement Flocon
        </Link>

        {isAdmin && (
          <>
            <div className='nav-caption'>ADMINISTRATION</div>

            <Link href='/admin' className={`nav-link ${pathname.startsWith('/admin') ? 'active' : ''}`}>
              <Shield size={18} />
              Administration
            </Link>
            <Link href='/combat' className={`nav-link ${pathname.startsWith('/combat') ? 'active' : ''}`}>
              <Swords size={18} />
              Système de combat
            </Link>
          </>
        )}
      </nav>

      <div className='sidebar-bottom'>
        <Link href='/profil' className='profile-link'>
          <span className='avatar'>
            {loading ? (
              <UserRound size={17} />
            ) : profile?.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.avatar_url}
                alt='Photo de profil'
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  borderRadius: '50%',
                }}
              />
            ) : (
              initial
            )}
          </span>

          <span>
            <b>{loading ? 'Chargement...' : displayName}</b>
            <small>
              {loading
                ? ' '
                : isAdmin
                  ? 'Administrateur'
                  : user
                    ? 'Joueur connecté'
                    : 'Invité'}
            </small>
          </span>
        </Link>

        {user && (
          <button
            type='button'
            onClick={logout}
            className='logout-button'
          >
            <LogOut size={16} />
            Déconnexion
          </button>
        )}
      </div>
    </aside>
  );
}
