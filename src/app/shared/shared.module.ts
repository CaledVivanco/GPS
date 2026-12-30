import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import {
  Activity, AlertTriangle, ArrowLeft, ArrowRight, Ban, BadgeCheck, Bell, BellRing, CalendarDays, Check, CheckCircle2,
  ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircleDot, CircleStop, Clock, CloudOff, Compass, Copy, Crosshair,
  Download, Edit3, ExternalLink, Eye, EyeOff, FileClock, Filter, Flag, Footprints, Gauge, Headphones, HeartPulse, History,
  Info, LayoutDashboard, LifeBuoy, LoaderCircle, LocateFixed, LockKeyhole, LogIn, LogOut, Mail, Map, MapPin, Menu,
  MessageCircle, MessageCircleMore, MessageSquareText, MoreHorizontal, Navigation, Pause, Pencil, Phone, PhoneCall, Play,
  Plus, Radio, RadioTower, RefreshCw, Route, Satellite, SatelliteDish, Search, Send, Settings, Share2, ShieldAlert,
  ShieldCheck, Signal, SignalZero, Siren, SlidersHorizontal, Smartphone, Sparkles, Square, Sun, Timer, Trash2,
  TriangleAlert, UserCheck, UserPlus, UserRoundCheck, UserX, Users, UsersRound, Volume2, VolumeX, Waves, Wifi, WifiOff,
  WifiZero, X, LucideAngularModule
} from 'lucide-angular';
import { BrandMarkComponent } from './components/brand-mark.component';
import { EmptyStateComponent } from './components/empty-state.component';
import { LiveMapComponent } from './components/live-map.component';
import { ModalComponent } from './components/modal.component';
import { ToastHostComponent } from './components/toast-host.component';
import { TourChatComponent } from './components/tour-chat.component';

const icons = {
  Activity, AlertTriangle, ArrowLeft, ArrowRight, Ban, BadgeCheck, Bell, BellRing, CalendarDays, Check, CheckCircle2,
  ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircleDot, CircleStop, Clock, CloudOff, Compass, Copy, Crosshair,
  Download, Edit3, ExternalLink, Eye, EyeOff, FileClock, Filter, Flag, Footprints, Gauge, Headphones, HeartPulse, History,
  Info, LayoutDashboard, LifeBuoy, LoaderCircle, LocateFixed, LockKeyhole, LogIn, LogOut, Mail, Map, MapPin, Menu,
  MessageCircle, MessageCircleMore, MessageSquareText, MoreHorizontal, Navigation, Pause, Pencil, Phone, PhoneCall, Play,
  Plus, Radio, RadioTower, RefreshCw, Route, Satellite, SatelliteDish, Search, Send, Settings, Share2, ShieldAlert,
  ShieldCheck, Signal, SignalZero, Siren, SlidersHorizontal, Smartphone, Sparkles, Square, Sun, Timer, Trash2,
  TriangleAlert, UserCheck, UserPlus, UserRoundCheck, UserX, Users, UsersRound, Volume2, VolumeX, Waves, Wifi, WifiOff,
  WifiZero, X
};

@NgModule({
  declarations: [BrandMarkComponent, ToastHostComponent, ModalComponent, EmptyStateComponent, LiveMapComponent, TourChatComponent],
  imports: [CommonModule, RouterModule, FormsModule, ReactiveFormsModule, LucideAngularModule.pick(icons)],
  exports: [
    CommonModule,
    RouterModule,
    FormsModule,
    ReactiveFormsModule,
    LucideAngularModule,
    BrandMarkComponent,
    ToastHostComponent,
    ModalComponent,
    EmptyStateComponent,
    LiveMapComponent,
    TourChatComponent
  ]
})
export class SharedModule {}
