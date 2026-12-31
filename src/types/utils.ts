
export interface ShopData {
  name: string
  cellphone: string
}



interface RegisterFormData {
  storeName: string;
  storePhone: string;
  userName: string;
  userEmail: string;
  userPassword: string;
  confirmPassword: string;
}

export interface RegisterFormProps {
  step: number;
  formData: RegisterFormData;
  handleChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleNameChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handlePhoneChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleBlur: (e: React.FocusEvent<HTMLInputElement>) => void;
  nextStep: () => void;
  isLoading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  errors: Partial<RegisterFormData>;
  touched: Record<string, boolean>;
}

export interface AuthBreadcrumbProps {
  currentStep: number;
  setStep: (step: number) => void;
  isStepValid: boolean;
}

export interface AuthLayoutProps {
  children: React.ReactNode;
  title: string;
}

export interface AuthFormFooterProps {
  isLogin?: boolean;
}

export interface AuthButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary";
  withArrow?: boolean;
  isLoading?: boolean;
}

export interface AuthFormInputProps {
  type: string;
  name: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onBlur?: (e: React.FocusEvent<HTMLInputElement>) => void;
  placeholder: string;
  label: string;
  required?: boolean;
  showPasswordToggle?: boolean;
  error?: string;
  disabled?: boolean;
}

export interface LoginFormProps {
  formData: LoginFormData;
  handleChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleBlur?: (e: React.FocusEvent<HTMLInputElement>) => void;
  isLoading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  errors?: Partial<LoginFormData>;
  touched?: Record<string, boolean>;
}

export interface LoginFormData {
  email: string;
  password: string;
}

export interface RegisterData {
  referral_code?: string;
  shop: {
    name: string;
    cellphone: string;
    address_street: string;
    address_number: string;
    address_complement?: string;
    address_neighborhood: string;
    address_city: string;
    address_state: string;
  };
  /** Pin escolhido no mapa; vira a localização da loja usada na taxa por km */
  shop_location?: { latitude: number; longitude: number; address: string };
  shop_user: {
    name: string;
    email: string;
    password: string;
  };
  shop_billing_config: {
    document: string;
    billing_email: string;
  };
}


export interface ShopUserData {
  name: string
  email: string
  password: string
}

export type LoginResponse = {
  token: string
  user: UserData
}

export interface LoginData {
  email: string;
  password: string;
}

export interface RegisterStep1Props {
  formData: Pick<RegisterFormData, 'storeName' | 'storePhone'>;
  handleChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handlePhoneChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleBlur: (e: React.FocusEvent<HTMLInputElement>) => void;
  nextStep: () => void;
  errors: Partial<Pick<RegisterFormData, 'storeName' | 'storePhone'>>;
  touched: Record<string, boolean>;
}

export interface RegisterStep2Props {
  formData: Pick<RegisterFormData, 'userName' | 'userEmail' | 'userPassword' | 'confirmPassword'>;
  handleChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleBlur: (e: React.FocusEvent<HTMLInputElement>) => void;
  isLoading: boolean;
  errors: Partial<Pick<RegisterFormData, 'userName' | 'userEmail' | 'userPassword' | 'confirmPassword'>>;
  touched: Record<string, boolean>;
}

export interface RegisterFormProps {
  step: number;
  formData: RegisterFormData;
  handleChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  nextStep: () => void;
  isLoading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  errors: Partial<RegisterFormData>;
}

export type ShopStatusType = 'draft' | 'published' | 'paused' | 'archived';

export interface ShopGroupSummary {
  id: number;
  slug: string;
  name: string;
  status: string;
  billing_delinquent: boolean;
  delinquent_since?: string | null;
  max_auto_shops?: number;
  active_shops_count?: number;
  published_shops_count?: number;
}

export interface AccessibleShop {
  id: number;
  slug: string;
  name: string;
  status: ShopStatusType | string;
  approved: boolean;
  blocked?: boolean;
  address?: string | null;
  cellphone?: string | null;
  display_order?: number;
  role: string;
  permissions?: string[];
}

export interface UserData {
  id?: string | number;
  email: string;
  name: string;
  phone?: string | null;
  role: string;
  is_master?: boolean;
  active_shop_id?: number | null;
  shop_ids?: number[];
  permissions?: string[];
  permission_profile?: string | null;
  group?: ShopGroupSummary | null;
  accessible_shops?: AccessibleShop[];
  shop?: {
    id: string;
    type: string;
    attributes: {
      id?: number;
      group_id?: number;
      group_slug?: string | null;
      group_name?: string | null;
      status?: ShopStatusType | string;
      display_order?: number;
      published_shops_count?: number;
      is_multishop?: boolean;
      billing_delinquent?: boolean;
      cellphone: string;
      name: string;
      slug: string;
      address?: string | null;
      approved: boolean;
    };
  } | null;
}
