import { Routes } from '@angular/router';
import {
  ROOT_APPLICATIONS,
  ROOT_CONFIGURATION,
  ROOT_HOME,
  ROOT_LOGIN,
  ROOT_PACKAGES,
  ROOT_REGISTER,
  ROOT_USUERS,
} from './config/config';
import { AuthGuard } from './shared/guards/auth.guard';
import { ROOT_CONTRACTS } from './config/config';

export const routes: Routes = [
  {
    path: ROOT_LOGIN,
    loadComponent: () =>
      import('./shared/components/login/login.component').then(
        (m) => m.LoginComponent
      ),
  },
  {
    // Enlace del correo de "¿Olvidaste tu contraseña?"
    path: 'reset-password',
    loadComponent: () =>
      import('./shared/components/reset-password/reset-password.component').then(
        (m) => m.ResetPasswordComponent
      ),
  },
  {
    path: ROOT_REGISTER,
    loadComponent: () =>
      import('./shared/components/register/register.component').then(
        (m) => m.RegisterComponent
      ),
  },
  {
    path: '',
    loadComponent: () => import('./shared/components/layout/layout.component'),
    children: [
      {
        path: ROOT_HOME,
        loadComponent: () => import('./feature/home/home.component').then((m) => m.HomeComponent),
        canActivate: [AuthGuard],
      },
      {
        path: ROOT_USUERS,
        loadComponent: () => import('./feature/users/users.component').then((m) => m.UsersComponent),
        canActivate: [AuthGuard],
      },
      {
        path: 'user-dependencies',
        loadComponent: () => import('./feature/user-dependencies/user-dependencies.component').then((m) => m.UserDependenciesComponent),
        canActivate: [AuthGuard],
      },
      {
        path: ROOT_PACKAGES,
        loadComponent: () => import('./feature/packages/packages.component').then((m) => m.PackagesComponent),
        canActivate: [AuthGuard],
      },
      {
        path: ROOT_APPLICATIONS,
        loadComponent: () => import('./feature/applications/applications.component').then((m) => m.ApplicationsComponent),
        canActivate: [AuthGuard],
      },
      {
        path: ROOT_CONTRACTS,
        loadComponent: () => import('./feature/contracts/contracts.component').then((m) => m.ContractsComponent),
        canActivate: [AuthGuard],
      },
      {
        path: ROOT_CONFIGURATION,
        loadComponent: () => import('./feature/setup/setup.component').then((m) => m.SetupComponent),
        canActivate: [AuthGuard],
      },
      {
        // Parámetros del cotizador de la landing (solo adminAuthoriza)
        path: 'cotizador',
        loadComponent: () => import('./feature/cotizador/cotizador.component').then((m) => m.CotizadorComponent),
        canActivate: [AuthGuard],
      },
      {
        // Opiniones de los clientes para las landings (solo adminAuthoriza)
        path: 'opiniones',
        loadComponent: () => import('./feature/opiniones/opiniones.component').then((m) => m.OpinionesComponent),
        canActivate: [AuthGuard],
      },
      {
        // Servicios recomendados (aliados) que salen en InOut (solo adminAuthoriza)
        path: 'aliados',
        loadComponent: () => import('./feature/aliados/aliados.component').then((m) => m.AliadosComponent),
        canActivate: [AuthGuard],
      },
      {
        // Socios comerciales: código, clientes que traen y su comisión (solo adminAuthoriza)
        path: 'socios',
        loadComponent: () => import('./feature/socios/socios.component').then((m) => m.SociosComponent),
        canActivate: [AuthGuard],
      },
      {
        // Compras con App Store / Google Play en las apps (hoy Kiri) (solo adminAuthoriza)
        path: 'compras-tienda',
        loadComponent: () => import('./feature/compras-tienda/compras-tienda.component').then((m) => m.ComprasTiendaComponent),
        canActivate: [AuthGuard],
      },
      {
        // Comisiones del ecosistema por periodo (solo adminAuthoriza)
        path: 'comisiones',
        loadComponent: () => import('./feature/comisiones/comisiones.component').then((m) => m.ComisionesComponent),
        canActivate: [AuthGuard],
      },
      {
        path: 'change-password',
        loadComponent: () =>
          import(
            './shared/components/change-password/change-password.component'
          ).then((m) => m.ChangePasswordComponent),
      },
      {
        path: '',
        redirectTo: 'home',
        pathMatch: 'full',
      },
    ],
  },
  {
    path: '**',
    redirectTo: 'home',
  },
];
