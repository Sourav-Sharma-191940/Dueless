from django.urls import path

from .views import (
    AccountView,
    CsrfView,
    LoginView,
    LogoutView,
    MeView,
    PasswordView,
    ProfileView,
    SessionsView,
    SettingsView,
    SignupView,
)

urlpatterns = [
    path("auth/csrf", CsrfView.as_view(), name="auth-csrf"),
    path("auth/signup", SignupView.as_view(), name="auth-signup"),
    path("auth/login", LoginView.as_view(), name="auth-login"),
    path("auth/logout", LogoutView.as_view(), name="auth-logout"),
    path("auth/me", MeView.as_view(), name="auth-me"),
    path("auth/password", PasswordView.as_view(), name="auth-password"),
    path("auth/sessions", SessionsView.as_view(), name="auth-sessions"),
    path("profile", ProfileView.as_view(), name="profile"),
    path("settings", SettingsView.as_view(), name="settings"),
    path("account", AccountView.as_view(), name="account"),
]
